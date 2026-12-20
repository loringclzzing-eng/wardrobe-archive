
/* ============================================================
 * 衣橱档案 M1 · 单文件原生 JS
 * 模块目录：
 *   0. 常量与枚举
 *   1. 通用工具函数
 *   2. 图片处理（拍照压缩 / 缩略图 / ObjectURL 缓存）
 *   3. IndexedDB 数据层
 *   4. 全局状态
 *   5. 通用 UI（Toast / 模态 / 图标）
 *   6. Hash 路由
 *   7. 衣橱列表视图
 *   8. 服装详情视图
 *   9. 录入/编辑表单视图
 *  10. 设置视图（备份 / 导入 / 清空）
 *  11. 初始化
 * ============================================================ */

/* ===== 模块 0：常量与枚举 ===== */

var DATA_VERSION = '1.0';                 // 数据结构版本，导入备份时校验
var DB_NAME = 'wardrobe_archive_db';      // IndexedDB 库名
var DB_VERSION = 1;

// 品类枚举（已按确认决策：配饰拆为 包 / 围巾 / 帽子）
var CATEGORIES = ['内搭','外套','裤装','裙装','鞋履','包','围巾','帽子'];
// 品类 → 槽位映射（M2 穿搭画布使用，M1 先建立常量）
var CATEGORY_SLOT = {
  '内搭':'top','裤装':'bottom','裙装':'bottom','外套':'outer',
  '鞋履':'footwear','包':'bag','围巾':'scarf','帽子':'hat'
};
var SEASONS = ['春','夏','秋','冬','四季'];
var OCCASIONS = ['工作','日常','运动','正式','户外','社交'];
var CONDITIONS = ['全新','良好','轻微磨损','需修补','待退役'];
var STATUSES = ['在橱','收纳','退役'];
var STYLE_PRESETS = ['休闲','商务','运动','机能','简约','复古','户外'];

// 预设主色：名称 + 色值
var COLOR_PRESETS = [
  {name:'黑',hex:'#1C1C1C'},{name:'白',hex:'#F2F2EE'},{name:'灰',hex:'#8A8A8A'},
  {name:'藏蓝',hex:'#2F4A6E'},{name:'蓝',hex:'#5B82A8'},{name:'卡其',hex:'#A89B7E'},
  {name:'军绿',hex:'#56604F'},{name:'绿',hex:'#5E8C6A'},{name:'棕',hex:'#7A5A44'},
  {name:'红',hex:'#B4503A'},{name:'橙',hex:'#D08A4E'},{name:'黄',hex:'#D9C266'},
  {name:'紫',hex:'#8467A3'},{name:'粉',hex:'#D9A0A8'}
];

// 图片压缩参数（与产品方案 7.1 一致）
var PHOTO_FULL_EDGE = 800;     // 详情图长边
var PHOTO_THUMB_EDGE = 200;    // 列表缩略图长边
var PHOTO_QUALITY = 0.82;

/* ===== 模块 1：通用工具函数 ===== */

/**
 * 生成唯一 ID：前缀 + 36 进制时间戳 + 随机串
 * @param {string} prefix 记录前缀，如 'c' 表示服装
 * @returns {string}
 */
function uid(prefix){
  return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2,8);
}

/**
 * HTML 文本转义，防止用户输入破坏结构（所有用户文本渲染前必须经过此函数）
 * @param {*} s 原始值
 * @returns {string}
 */
function esc(s){
  if(s === null || s === undefined) return '';
  return String(s).replace(/[&<>"']/g, function(ch){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch];
  });
}

/**
 * 数值四舍五入到指定小数位，避免浮点误差
 * @param {number} n
 * @param {number} digits 小数位数
 * @returns {number}
 */
function roundTo(n, digits){
  var f = Math.pow(10, digits);
  return Math.round(n * f) / f;
}

/**
 * 本地日期 → YYYY-MM-DD（按本地时区，不使用 toISOString 以免时区偏移）
 * @param {Date} d
 * @returns {string}
 */
function toDateStr(d){
  var m = String(d.getMonth()+1).padStart(2,'0');
  var day = String(d.getDate()).padStart(2,'0');
  return d.getFullYear() + '-' + m + '-' + day;
}

/** 今天的日期字符串 */
function todayStr(){ return toDateStr(new Date()); }

/**
 * 友好日期显示：YYYY-MM-DD → YYYY年M月D日；空值显示占位
 * @param {string} str
 * @returns {string}
 */
function prettyDate(str){
  if(!str) return '—';
  var parts = str.split('-');
  if(parts.length !== 3) return esc(str);
  return parts[0] + '年' + Number(parts[1]) + '月' + Number(parts[2]) + '日';
}

/**
 * Blob → base64 字符串（导出备份时使用）
 * @param {Blob} blob
 * @returns {Promise<string>} dataURL 形式的 base64
 */
function blobToBase64(blob){
  return new Promise(function(resolve,reject){
    var reader = new FileReader();
    reader.onload = function(){ resolve(reader.result); };
    reader.onerror = function(){ reject(reader.error); };
    reader.readAsDataURL(blob);
  });
}

/**
 * base64 dataURL → Blob（导入备份时使用）
 * @param {string} dataURL
 * @returns {Blob}
 */
function base64ToBlob(dataURL){
  var parts = dataURL.split(',');
  var mimeMatch = /data:(.*?);base64/.exec(parts[0]);
  var mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  var bin = atob(parts[1]);
  var len = bin.length;
  var arr = new Uint8Array(len);
  for(var i=0;i<len;i++){ arr[i] = bin.charCodeAt(i); }
  return new Blob([arr], {type:mime});
}

/**
 * 触发浏览器下载
 * @param {string} filename
 * @param {Blob} blob
 */
function downloadBlob(filename, blob){
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function(){ URL.revokeObjectURL(url); }, 1000);
}

/**
 * 简单防抖（搜索框输入时使用）
 * @param {Function} fn
 * @param {number} wait 毫秒
 * @returns {Function}
 */
function debounce(fn, wait){
  var timer = null;
  return function(){
    var ctx = this, args = arguments;
    clearTimeout(timer);
    timer = setTimeout(function(){ fn.apply(ctx, args); }, wait);
  };
}

/* ===== 模块 2：图片处理 ===== */

// ObjectURL 缓存：同一 Blob 复用 URL，避免重复创建与内存泄漏
var objectUrlCache = new Map();

/**
 * 获取 Blob 的 ObjectURL（带缓存）
 * @param {Blob} blob
 * @returns {string}
 */
function urlFor(blob){
  if(!blob) return '';
  if(!objectUrlCache.has(blob)){
    objectUrlCache.set(blob, URL.createObjectURL(blob));
  }
  return objectUrlCache.get(blob);
}

/**
 * 等比压缩图片：读取文件 → canvas 重绘 → 输出 JPEG Blob
 * 原图小于目标边长时不放大，保持原尺寸
 * @param {File|Blob} file 原始图片文件
 * @param {number} maxEdge 目标长边像素
 * @returns {Promise<Blob>}
 */
function compressImage(file, maxEdge){
  return new Promise(function(resolve,reject){
    var srcUrl = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function(){
      var w = img.naturalWidth, h = img.naturalHeight;
      var scale = Math.min(1, maxEdge / Math.max(w,h)); // 不放大
      var targetW = Math.round(w * scale);
      var targetH = Math.round(h * scale);
      var canvas = document.createElement('canvas');
      canvas.width = targetW; canvas.height = targetH;
      var ctx = canvas.getContext('2d');
      // 白色底，防止透明 PNG 转 JPEG 后出现黑底
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0,0,targetW,targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);
      URL.revokeObjectURL(srcUrl);
      canvas.toBlob(function(blob){
        if(blob){ resolve(blob); } else { reject(new Error('图片压缩失败')); }
      }, 'image/jpeg', PHOTO_QUALITY);
    };
    img.onerror = function(){
      URL.revokeObjectURL(srcUrl);
      reject(new Error('图片读取失败'));
    };
    img.src = srcUrl;
  });
}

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
