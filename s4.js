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

/** 状态循环：在橱 → 收纳 → 退役 → 在橱 */
function nextStatus(status){
  var idx = STATUSES.indexOf(status);
  return STATUSES[(idx + 1) % STATUSES.length];
}

/** 详情属性行集合 */
function detailAttrRows(it){
  var rows = [
    attrRow('品类', esc(it.category) + (it.subCategory ? ' · ' + esc(it.subCategory) : '')),
    attrRow('主色', it.color ? '<span class="color-chip-inline"><span class="color-swatch" style="background:' + esc(it.color) + '"></span>' + esc(it.color) + '</span>' : '未标注'),
    attrRow('适用季节', (it.seasons && it.seasons.length) ? it.seasons.map(function(s){return tagInline(s);}).join('') : '不限'),
    attrRow('适用场合', (it.occasions && it.occasions.length) ? it.occasions.map(function(s){return tagInline(s);}).join('') : '通用'),
    attrRow('风格标签', (it.styleTags && it.styleTags.length) ? it.styleTags.map(function(s){return tagInline(s);}).join('') : '未标注'),
    attrRow('材质', esc(it.material) || '未标注'),
    attrRow('尺码', esc(it.size) || '未标注'),
    attrRow('购入日期', prettyDate(it.purchaseDate)),
    attrRow('购入成本', it.cost !== null && it.cost !== '' && it.cost !== undefined ? roundTo(Number(it.cost),2) + ' 元' : '未记录'),
    attrRow('成色', esc(it.condition)),
    attrRow('当前状态', esc(it.status)),
    attrRow('穿着次数', '0 次（穿搭记录将在 M2 开放）'),
    attrRow('最近穿着', '—'),
    attrRow('问题备注', esc(it.problemNote) || '无')
  ];
  return rows.join('');
}
