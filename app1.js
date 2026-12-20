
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
  {name:'黑',hex:'#1C1C1C'},{name:'白',hex:'#F2F2EE'},{name:'灰',hex:'#8A8A8'},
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

/**
 * 打开自定义确认模态框
 * @param {Object} opts {title, message, confirmText, cancelText, danger}
 * @returns {Promise<boolean>} 用户确认 resolve(true)，取消 resolve(false)
 */
function confirmModal(opts){
  return new Promise(function(resolve){
    var root = document.getElementById('modal-root');
    var mask = document.createElement('div');
    mask.className = 'modal-mask';
    mask.innerHTML =
      '<div class="modal" role="dialog" aria-modal="true">' +
        '<h3>' + esc(opts.title) + '</h3>' +
        '<p>' + esc(opts.message) + '</p>' +
        '<div class="modal-actions">' +
          '<button class="btn btn-sm btn-outline" data-act="cancel">' + esc(opts.cancelText || '取消') + '</button>' +
          '<button class="btn btn-sm ' + (opts.danger ? 'btn-danger' : 'btn-primary') + '" data-act="ok">' + esc(opts.confirmText || '确认') + '</button>' +
        '</div>' +
      '</div>';
    function close(val){
      mask.remove();
      resolve(val);
    }
    mask.addEventListener('click', function(e){
      if(e.target === mask) close(false);
      var act = e.target.getAttribute && e.target.getAttribute('data-act');
      if(act === 'ok') close(true);
      if(act === 'cancel') close(false);
    });
    root.appendChild(mask);
  });
}

/**
 * 内联 SVG 图标库（统一 24×24 viewBox，不使用 emoji）
 * @param {string} name
 * @returns {string}
 */
function icon(name){
  var paths = {
    camera:'<path d="M9 4l-1.2 2H4a2 2 0 00-2 2v11a2 2 0 002 2h16a2 2 0 002-2V8a2 2 0 00-2-2-2h-3.8L15 4H9zm3 5a4.5 4.5 0 110 9 4.5 4.5 0 010-9zm0 2a2.5 2.5 0 100 5 2.5 2.5 0 000-5z"/>',
    search:'<path d="M10 4a6 6 0 103.7 10.7l4.3 4.3 1.4-1.4-4.3-4.3A6 6 0 0010 4zm0 2a4 4 0 110 8 4 4 0 010-8z"/>',
    plus:'<path d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6V5z"/>',
    back:'<path d="M15.5 4.5L7 12l8.5 7.5 1.4-1.4L9.8 12l7.1-6.1-1.4-1.4z"/>',
    edit:'<path d="M4 17.2V20h2.8L18.3 8.5l-2.8-2.8L4 17.2zM19.6 4.4a1 1 0 00-1.4 0l-1.6 1.6 2.8 2.8 1.6-1.6a1 1 0 000-1.4l-1.4-1.4z"/>',
    trash:'<path d="M6 7h12l-1 13a2 2 0 01-2 2H9a2 2 0 01-2-2L6 7zm3 3v9h2v-9H9zm4 0v9h2v-9h-2zM9 4V3a1 1 0 011-1h4a1 1 0 011 1v1h5v2H4V4h5z"/>',
    upload:'<path d="M11 3v9.2L7.6 8.8 6.2 10.2 12 16l5.8-5.8-1.4-1.4L13 12.2V3h-2zM4 18v2h16v-2h-2v0H6v0H4z"/>',
    download:'<path d="M13 11V3h-2v8H6.2l5.8 5.8L17.8 11H13zM4 18v2h16v-2h2v2a2 2 0 01-2 2H4a2 2 0 01-2-2v-2h2z"/>',
    refresh:'<path d="M12 4V1L7 6l5 5V7a5 5 0 11-5 5H5a7 7 0 107-8z"/>',
    hanger:'<path d="M12 3a2 2 0 012 2c0 .8-.5 1.4-1 1.7l8.4 5.5A1.5 1.5 0 0120.5 15h-17a1.5 1.5 0 01-.9-2.8L11 6.7A2 2 0 0112 3zm-8 14h16v2H4v-2z"/>',
    star:'<path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9 2.9-6z"/>',
    close:'<path d="M6.4 5L5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12 19 6.4 17.6 5 12 10.6 6.4 5z"/>',
    note:'<path d="M5 3h14a1 1 0 011 1v16a1 1 0 01-1 1H5a1 1 0 01-1-1V4a1 1 0 011-1zm2 5v2h10V8H7zm0 4v2h10v-2H7zm0 4v2h7v-2H7z"/>',
    swap:'<path d="M7 5h13l-3-3 1.4-1.4L24 4.5 18.4 10 17 8.6 20 6H7V5zm10 14H4l3 3-1.4 1.4L0 19.5 5.6 14 7 15.4 4 18h13v1z"/>',
    check:'<path d="M9.5 17.2L4.3 12l1.4-1.4 3.8 3.8 8.6-8.6L19.5 7.2 9.5 17.2z"/>',
    calendar:'<path d="M5 4h2V2h2v2h6V2h2v2h2a2 2 0 012 2v15a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2zm0 6v11h14V10H5zm2 3h4v4H7v-4z"/>'
  };
  return '<svg viewBox="0 0 24 24">' + (paths[name] || '') + '</svg>';
}

/**
 * 渲染小星条（只读，用于列表卡片）
 * @param {number} favorite 1-5
 * @returns {string}
 */
function miniStars(favorite){
  var html = '<span class="mini-stars" aria-label="喜爱度' + favorite + '分">';
  for(var i=1;i<=5;i++){
    html += '<svg viewBox="0 0 24 24" class="' + (i <= favorite ? 'on' : '') + '"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9 2.9-6z"/></svg>';
  }
  return html + '</span>';
}

/* ===== 模块 6：Hash 路由 =====
 * 路由表：
 *   #/wardrobe      衣橱列表（默认）
 *   #/new           新增服装
 *   #/edit/:id      编辑服装
 *   #/item/:id      服装详情
 *   #/style         搭配（M2 占位）
 *   #/logs          记录（M3 占位）
 *   #/settings      设置
 */

/** 路由主入口：根据当前 hash 渲染对应视图 */
function router(){
  var hash = location.hash || '#/wardrobe';
  var app = document.getElementById('app');
  app.scrollTop = 0;
  updateNavActive(hash);
  if(/^#\/item\//.test(hash)){
    renderDetail(hash.split('/')[2]);
    return;
  }
  if(/^#\/edit\//.test(hash)){
    renderForm(hash.split('/')[2]);
    return;
  }
  if(hash === '#/new'){ renderForm(null); return; }
  if(hash === '#/settings'){ renderSettings(); return; }
  if(/^#\/logedit\//.test(hash)){ renderLogForm(hash.split('/')[2]); return; }
  if(hash === '#/lognew'){ renderLogForm(null); return; }
  if(hash === '#/style'){ renderStyle(); return; }
  if(hash === '#/stats'){ renderStats(); return; }
  if(hash === '#/logs'){ renderLogs(); return; }
  if(hash === '#/wardrobe' || hash === '#/' || hash === '#'){
    renderWardrobe();
    return;
  }
  // 未知 hash：直接渲染衣橱列表，不依赖修改 hash 触发事件
  renderWardrobe();
}

/** 更新底部导航高亮：详情/表单归属于衣橱 Tab */
function updateNavActive(hash){
  var navKey = 'wardrobe';
  if(hash.indexOf('#/style') === 0) navKey = 'style';
  else if(hash.indexOf('#/logs') === 0 ||
          hash.indexOf('#/stats') === 0 ||
          hash.indexOf('#/lognew') === 0 ||
          hash.indexOf('#/logedit') === 0) navKey = 'logs';
  else if(hash.indexOf('#/settings') === 0) navKey = 'settings';
  var tabs = document.querySelectorAll('.tab-item');
  tabs.forEach(function(tab){
    tab.classList.toggle('active', tab.getAttribute('data-nav') === navKey);
  });
}

/** 未上线模块的占位视图 */
function renderPlaceholder(title, milestone){
  var app = document.getElementById('app');
  app.innerHTML =
    '<div class="placeholder-view">' +
      '<div class="empty-mark">' + icon('hanger') + '</div>' +
      '<h3>' + esc(title) + '模块将在 ' + milestone + ' 上线</h3>' +
      '<p style="color:var(--sub);font-size:13.5px;margin-top:6px">当前版本先完成衣橱建档，后续按里程碑逐步开放。</p>' +
      '<a class="btn btn-primary" style="margin-top:20px" href="#/wardrobe">返回衣橱</a>' +
    '</div>';
}

/* ===== 模块 7：衣橱列表视图 ===== */

/** 渲染衣橱列表（含筛选条、搜索、排序、网格、空态、添加按钮） */
function renderWardrobe(){
  var app = document.getElementById('app');
  var f = state.filters;
  // 状态筛选 chips
  var statusLabels = ['全部'].concat(STATUSES);
  var statusChips = statusLabels.map(function(label){
    return chipHtml(label, f.status === label);
  }).join('');
  // 品类筛选 chips
  var categoryLabels = ['全部'].concat(CATEGORIES);
  var categoryChips = categoryLabels.map(function(label){
    return chipHtml(label, f.category === label);
  }).join('');
  app.innerHTML =
    '<div class="list-toolbar">' +
      '<div class="search-box">' + icon('search') +
        '<input class="input" id="search-input" type="search" value="' + esc(f.q) + '" placeholder="搜索名称、品类、材质…" aria-label="搜索服装">' +
      '</div>' +
      '<div class="sort-inline">' +
        '<span style="font-size:13px;color:var(--sub)">排序</span>' +
        '<select class="select" id="sort-select" aria-label="排序方式">' +
          '<option value="updated"' + (f.sort==='updated'?' selected':'') + '>最近更新</option>' +
          '<option value="created"' + (f.sort==='created'?' selected':'') + '>名称</option>' +
          '<option value="name"' + (f.sort==='name'?' selected':'') + '>名称</option>' +
          '<option value="favorite"' + (f.sort==='favorite'?' selected':'') + '>喜爱度</option>' +
        '</select>' +
      '</div>' +
      '<div class="chip-row" id="status-chips" role="group" aria-label="按状态筛选">' + statusChips + '</div>' +
      '<div class="chip-row" id="category-chips" role="group" aria-label="按品类筛选">' + categoryChips + '</div>' +
    '</div>' +
    '<div id="grid-container" class="item-grid"></div>' +
    '<a class="fab" href="#/new" aria-label="添加服装">' + icon('plus') + '</a>';
  bindWardrobeEvents();
  refreshGrid();
}

/**
 * 生成单个胶囊按钮 HTML
 * @param {string} label
 * @param {boolean} active
 * @returns {string}
 */
function chipHtml(label, active){
  return '<button type="button" class="chip' + (active ? ' active' : '') + '">' + esc(label) + '</button>';
}

/** 单张服装卡片 HTML */
function itemCardHtml(it){
  var thumb = it.photos && it.photos.front ? urlFor(it.photos.front.thumb) : '';
  var badgeClass = it.status === '退役' ? 'retired' : 'stored';
  return '<a class="card item-card" href="#/item/' + esc(it.id) + '">' +
    '<div class="item-photo">' +
      (thumb ? '<img src="' + thumb + '" alt="' + esc(it.name) + '">' : '<span class="no-photo">' + icon('hanger') + '</span>') +
      (it.status !== '在橱' ? '<span class="status-badge ' + badgeClass + '">' + esc(it.status) + '</span>' : '') +
    '</div>' +
    '<div class="item-body">' +
      '<div class="item-name">' + esc(it.name) + '</div>' +
      '<div class="item-meta"><span>' + esc(it.category) + '</span><span class="dot-sep"></span>' + miniStars(it.favorite) + '</div>' +
    '</div>' +
  '</a>';
}

/** 网格空态：区分「首次使用」与「筛选无结果」 */
function gridEmptyHtml(){
  if(state.items.length === 0){
    return '<div class="empty">' +
      '<div class="empty-mark">' + icon('hanger') + '</div>' +
      '<h3>还没有服装档案</h3><p>拍下第一件衣服，开始建立你的衣橱。</p>' +
      '<a class="btn btn-primary" href="#/new">' + icon('plus') + '添加第一件</a>' +
    '</div>';
  }
  return '<div class="empty">' +
    '<div class="empty-mark">' + icon('search') + '</div>' +
    '<h3>没有符合条件的服装</h3><p>试试更换关键词或筛选条件。</p>' +
    '<button type="button" class="btn btn-outline" data-app-action="clear-filters">清空筛选</button>' +
  '</div>';
}

/** 仅刷新网格区域（搜索/排序时调用，避免整体重渲染导致输入框失焦） */
function refreshGrid(){
  var f = state.filters;
  var list = sortItems(filterItems(state.items, f), f.sort);
  var grid = document.getElementById('grid-container');
  if(!grid) return;
  if(list.length){
    grid.className = 'item-grid';
    grid.innerHTML = list.map(itemCardHtml).join('');
  }else{
    grid.className = '';
    grid.innerHTML = gridEmptyHtml();
  }
}

/** 绑定列表页事件（搜索、排序、两组筛选 chips） */
function bindWardrobeEvents(){
  var f = state.filters;
  var searchInput = document.getElementById('search-input');
  // 输入防抖：只更新关键词与网格，保留输入焦点
  searchInput.addEventListener('input', debounce(function(){
    f.q = searchInput.value;
    refreshGrid();
  }, 250));
  var sortSelect = document.getElementById('sort-select');
  sortSelect.addEventListener('change', function(){
    f.sort = sortSelect.value;
    refreshGrid();
  });
  // 状态筛选：点击 chip 更新状态后整体重渲染
  document.getElementById('status-chips').addEventListener('click', function(e){
    var btn = e.target.closest('.chip');
    if(!btn) return;
    f.status = btn.textContent.trim();
    renderWardrobe();
  });
  // 品类筛选
  document.getElementById('category-chips').addEventListener('click', function(e){
    var btn = e.target.closest('.chip');
    if(!btn) return;
    f.category = btn.textContent.trim();
    renderWardrobe();
  });
}

/* ===== 模块 8：服装详情视图 ===== */

/**
 * 渲染服装详情
 * @param {string} id 服装 ID
 */
function renderDetail(id){
  var app = document.getElementById('app');
  dbGet('clothing', id).then(function(it){
    if(!it){
      app.innerHTML = '<div class="empty">' +
        '<div class="empty-mark">' + icon('hanger') + '</div>' +
        '<h3>未找到该服装</h3><p>它可能已被删除。</p>' +
        '<a class="btn btn-primary" href="#/wardrobe">返回衣橱</a></div>';
      return;
    }
    var photos = it.photos || {};
    var front = photos.front;
    var back = photos.back;
    // 当前展示的图片面：默认正面
    var currentSide = 'front';
    app.innerHTML =
      '<div class="back-row"><a class="btn btn-sm btn-outline" href="#/wardrobe">' + icon('back') + '返回衣橱</a></div>' +
      '<div class="detail-layout">' +
        '<div>' +
          '<div class="detail-gallery">' +
            '<img id="detail-img" src="' + urlFor(front.full) + '" alt="' + esc(it.name) + '正面图">' +
            (back ? '<div class="gallery-switch">' +
              '<button type="button" class="btn btn-sm" id="view-front">正面</button>' +
              '<button type="button" class="btn btn-sm" id="view-back">背面</button>' +
            '</div>' : '') +
          '</div>' +
          '<div class="detail-actions">' +
            '<a class="btn btn-outline" href="#/edit/' + esc(it.id) + '">' + icon('edit') + '编辑</a>' +
            '<button type="button" class="btn btn-ghost" id="status-cycle">标记为' + esc(nextStatus(it.status)) + '</button>' +
            '<button type="button" class="btn btn-danger-outline" id="delete-btn">' + icon('trash') + '删除</button>' +
          '</div>' +
        '</div>' +
        '<div>' +
          '<div class="detail-head"><h2>' + esc(it.name) + '</h2></div>' +
          '<div style="margin:2px 0 10px">' + miniStars(it.favorite) + '</div>' +
          '<div class="card attr-list"><dl>' + detailAttrRows(it) + '</dl></div>' +
        '</div>' +
      '</div>';
    bindDetailEvents(it, currentSide);
  }).catch(function(err){
    toast('详情加载失败：' + (err.message || err), true);
  });
}
