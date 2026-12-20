/**
 * 处理一张录入照片：同时生成详情图与缩略图
 * @param {File} file
 * @returns {Promise<{full:Blob, thumb:Blob}>}
 */
function processPhoto(file){
  return Promise.all([
    compressImage(file, PHOTO_FULL_EDGE),
    compressImage(file, PHOTO_THUMB_EDGE)
  ]).then(function(results){
    return {full: results[0], thumb: results[1]};
  });
}

/* ===== 模块 3：IndexedDB 数据层 =====
 * 全部 Promise 化封装，业务层不直接接触 IDB 事务
 * 对象仓库：
 *   clothing  服装（keyPath: id，索引 category / status）
 *   outfits   搭配方案（M2 启用）
 *   wearLogs  穿搭记录（M2/M3 启用）
 *   settings  设置项（keyPath: key）
 */

var dbPromise = null;

/**
 * 打开/初始化数据库（单例，重复调用复用同一连接）
 * @returns {Promise<IDBDatabase>}
 */
function openDB(){
  if(dbPromise) return dbPromise;
  dbPromise = new Promise(function(resolve,reject){
    var req = indexedDB.open(DB_NAME, DB_VERSION);
    // 首次创建或版本升级时建立对象仓库与索引
    req.onupgradeneeded = function(e){
      var db = e.target.result;
      if(!db.objectStoreNames.contains('clothing')){
        var store = db.createObjectStore('clothing', {keyPath:'id'});
        store.createIndex('category','category',{unique:false});
        store.createIndex('status','status',{unique:false});
      }
      if(!db.objectStoreNames.contains('outfits')){
        db.createObjectStore('outfits', {keyPath:'id'});
      }
      if(!db.objectStoreNames.contains('wearLogs')){
        db.createObjectStore('wearLogs', {keyPath:'id'});
      }
      if(!db.objectStoreNames.contains('settings')){
        db.createObjectStore('settings', {keyPath:'key'});
      }
    };
    req.onsuccess = function(){ resolve(req.result); };
    req.onerror = function(){ reject(req.error); };
  });
  return dbPromise;
}

/**
 * 执行一次 IDB 事务操作
 * @param {string} storeName 仓库名
 * @param {string} mode 事务模式 'readonly' | 'readwrite'
 * @param {Function} handler 接收 store，返回请求对象
 * @returns {Promise<*>}
 */
function tx(storeName, mode, handler){
  return openDB().then(function(db){
    return new Promise(function(resolve,reject){
      var t = db.transaction(storeName, mode);
      var store = t.objectStore(storeName);
      var req = handler(store);
      t.oncomplete = function(){ resolve(req ? req.result : undefined); };
      t.onerror = function(){ reject(t.error); };
      t.onabort = function(){ reject(t.error); };
    });
  });
}

/** 读取仓库全部记录 */
function dbGetAll(storeName){
  return tx(storeName, 'readonly', function(store){ return store.getAll(); });
}
/** 按主键读取单条 */
function dbGet(storeName, key){
  return tx(storeName, 'readonly', function(store){ return store.get(key); });
}
/** 写入/更新单条（put 为 upsert 语义） */
function dbPut(storeName, value){
  return tx(storeName, 'readwrite', function(store){ return store.put(value); });
}
/** 按主键删除 */
function dbDelete(storeName, key){
  return tx(storeName, 'readwrite', function(store){ return store.delete(key); });
}
/** 清空整个仓库 */
function dbClear(storeName){
  return tx(storeName, 'readwrite', function(store){ return store.clear(); });
}

/**
 * 读取设置单例（settings 仓库中 key='app' 的记录）
 * 不存在时返回默认设置
 * @returns {Promise<Object>}
 */
function loadSettings(){
  return dbGet('settings','app').then(function(rec){
    if(rec){
      // 统一迁移 AI 配置，保证内存中始终是完整字段
      rec.aiConfig = migrateAiConfig(rec.aiConfig);
      return rec;
    }
    return {
      key:'app',
      balanceWeight:0.30,
      avoidRepeatDays:2,
      aiConfig:defaultAiConfig()
    };
  });
}

/** 保存设置单例 */
function saveSettings(settings){
  settings.key = 'app';
  return dbPut('settings', settings);
}

/* ===== 模块 4：全局状态 ===== */

var state = {
  items: [],          // 全部服装记录
  settings: null,     // 设置单例
  logs: [],           // 全部穿搭记录（WearLog）
  outfits: [],        // 已保存搭配方案
  // 列表筛选与排序状态
  filters: {
    category:'全部',  // 品类筛选，'全部' 表示不限
    status:'在橱',    // 状态筛选，默认只看在橱
    q:'',             // 搜索关键词
    sort:'updated'    // updated | created | name | favorite
  }
};

/**
 * 加载全部服装、设置、穿搭记录与方案到内存
 * @returns {Promise<void>}
 */
function loadState(){
  return Promise.all([
    dbGetAll('clothing'), loadSettings(),
    dbGetAll('wearLogs'), dbGetAll('outfits')
  ]).then(function(results){
    state.items = results[0];
    state.settings = results[1];
    state.logs = results[2];
    state.outfits = results[3];
  });
}

/**
 * 列表过滤：按当前 filters 筛选服装
 * 纯函数，便于单元测试
 * @param {Array} items
 * @param {Object} filters
 * @returns {Array}
 */
function filterItems(items, filters){
  var q = (filters.q || '').trim().toLowerCase();
  return items.filter(function(it){
    if(filters.category !== '全部' && it.category !== filters.category) return false;
    if(filters.status !== '全部' && it.status !== filters.status) return false;
    if(q){
      var hay = [it.name, it.subCategory, it.material, it.problemNote]
        .concat(it.styleTags || []).join(' ').toLowerCase();
      if(hay.indexOf(q) === -1) return false;
    }
    return true;
  });
}

/**
 * 列表排序：按指定字段排序
 * 纯函数，空日期/空值统一排到末尾
 * @param {Array} items
 * @param {string} sort
 * @returns {Array}
 */
function sortItems(items, sort){
  var list = items.slice();
  list.sort(function(a,b){
    if(sort === 'name'){
      return String(a.name).localeCompare(String(b.name), 'zh-CN');
    }
    if(sort === 'favorite'){
      if(b.favorite !== a.favorite) return b.favorite - a.favorite;
    }
    if(sort === 'created'){
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    }
    // 默认 updated：按更新时间倒序，空值排后
    return (b.updatedAt || '').localeCompare(a.updatedAt || '');
  });
  return list;
}

/* ===== 模块 5：通用 UI（Toast / 模态 / 图标） ===== */

/**
 * 显示 Toast 轻提示，2.2 秒后自动消失
 * @param {string} msg
 * @param {boolean} isError 是否错误样式
 */
function toast(msg, isError){
  var root = document.getElementById('toast-root');
  var el = document.createElement('div');
  el.className = 'toast' + (isError ? ' toast-error' : '');
  el.textContent = msg;
  root.appendChild(el);
  setTimeout(function(){
    el.style.opacity = '0';
    el.style.transition = 'opacity .25s';
    setTimeout(function(){ el.remove(); }, 260);
  }, 2200);
}

/**
 * 打开自定义确认模态框
 * @param {Object} opts {title, message, confirmText, cancelText, danger}
 * @returns {Promise<boolean>} 用户确认 resolve(true)，取消 resolve(false)
 */