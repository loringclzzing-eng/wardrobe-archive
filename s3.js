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
    camera:'<path d="M9 4l-1.2 2H4a2 2 0 00-2 2v11a2 2 0 002 2h16a2 2 0 002-2V8a2 2 0 00-2-2h-3.8L15 4H9zm3 5a4.5 4.5 0 110 9 4.5 4.5 0 010-9zm0 2a2.5 2.5 0 100 5 2.5 2.5 0 000-5z"/>',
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
          '<option value="created"' + (f.sort==='created'?' selected':'') + '>录入时间</option>' +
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
