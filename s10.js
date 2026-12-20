/**
 * 生成整套方案的 1–3 条理由（方案 5.3）
 */
function buildOutfitReasons(slots, req, ctx, baseColor){
  var reasons = [];
  // 场合理由
  if(req.occasion) reasons.push('整套适合' + req.occasion + '场合');
  // 盘活理由：内搭或下装近 30 天未穿
  ['top','bottom'].forEach(function(slot){
    var it = slots[slot];
    if(it && ctx.recentCounts[it.id] === 0){
      reasons.push('「' + it.name + '」近 30 天未穿，适合盘活');
    }
  });
  // 颜色理由：外套与内搭同色系
  if(slots.outer && slots.top &&
     colorHarmony(slots.outer.color, baseColor) >= 0.9){
    reasons.push('外套与内搭同色系，层次清楚');
  }
  // 修补提示
  SLOT_ORDER.forEach(function(slot){
    var it = slots[slot];
    if(it && it.condition === '需修补'){
      reasons.push('「' + it.name + '」建议修补后穿着');
    }
  });
  return reasons.slice(0, 3);
}

/**
 * 手动组合冲突检测（方案 5.5）：只提示不阻止
 * @returns {Array<string>} 冲突文案列表，空数组表示无冲突
 */
function conflictInfo(item, req){
  var problems = [];
  if(req.occasion && (item.occasions || []).length > 0 &&
     item.occasions.indexOf(req.occasion) === -1){
    problems.push('场合不符');
  }
  if(req.season && (item.seasons || []).length > 0 &&
     item.seasons.indexOf(req.season) === -1 &&
     item.seasons.indexOf('四季') === -1){
    problems.push('季节不符');
  }
  return problems;
}

/* ===== 模块 13：搭配视图（需求表单 / 画布 / 更换 / 手动组合 / 保存） ===== */

// 搭配页工作状态（重渲染时保留）
var styleState = {
  req:{date:todayStr(), occasion:'', season:'', styleNote:''},
  plans:[], planIndex:0,
  source:'rule',        // rule（引擎生成）/ manual（发生过手动改动）
  swapHistory:{},       // slot → 该槽位已展示过的服装 id
  urls:[]               // 当前渲染产生的 blob URL，重渲染前统一释放
};

/** 渲染搭配页 */
function renderStyle(){
  // 注：blob URL 由全局 objectUrlCache 统一管理，不在此释放，否则缓存会返回失效 URL 导致裂图
  styleState.urls = [];
  var app = document.getElementById('app');
  app.innerHTML =
    '<div class="style-layout">' +
      '<div class="card req-card">' +
        '<div class="field-label">日期</div>' +
        '<input type="date" class="input" id="st-date" value="' + esc(styleState.req.date) + '">' +
        '<div class="field-label">场合</div>' +
        optionChips('st-occasion', OCCASIONS, styleState.req.occasion) +
        '<div class="field-label">季节</div>' +
        optionChips('st-season', ['春','夏','秋','冬'], styleState.req.season) +
        '<div class="field-label">风格备注（可选）</div>' +
        '<input type="text" class="input" id="st-note" maxlength="60" ' +
          'placeholder="如：见客户、想穿得利落些" value="' + esc(styleState.req.styleNote) + '">' +
        '<div style="display:flex;gap:9px;margin-top:14px">' +
          '<button type="button" class="btn btn-outline" style="flex:1" id="st-generate">' +
            icon('hanger') + '规则生成</button>' +
          '<button type="button" class="btn btn-primary" style="flex:1" id="st-ai">' +
            icon('star') + 'AI 生成</button>' +
        '</div>' +
        '<div class="help-text" id="st-fallback" style="margin-top:8px"></div>' +
      '</div>' +
      planSectionHtml() +
    '</div>';
  bindStyleEvents();
}

/**
 * 生成「不限 + 选项」单行胶囊组
 * @param {string} groupName 组标识
 * @param {Array<string>} labels 选项
 * @param {string} selected 当前选中值，'' 表示不限
 */
function optionChips(groupName, labels, selected){
  var html = '<div class="chip-row" data-group="' + groupName + '">' +
    '<button type="button" class="chip chip-mini' + (selected === '' ? ' active' : '') +
      '" data-val="">不限</button>';
  labels.forEach(function(lb){
    html += '<button type="button" class="chip chip-mini' + (selected === lb ? ' active' : '') +
      '" data-val="' + esc(lb) + '">' + esc(lb) + '</button>';
  });
  return html + '</div>';
}

/** 方案区 HTML：方案切换、画布、理由、操作 */
function planSectionHtml(){
  if(styleState.plans.length === 0) return '';
  var plan = styleState.plans[styleState.planIndex];
  var html = '<div class="plan-tabs">';
  for(var i = 0; i < styleState.plans.length; i++){
    html += '<button type="button" class="plan-tab' + (i === styleState.planIndex ? ' active' : '') +
      '" data-plan="' + i + '"><span class="pt-name">方案 ' + (i+1) + '</span>' +
      '<span class="pt-score">' + styleState.plans[i].score + ' 分</span></button>';
  }
  html += '</div>';
  html += '<div class="canvas-wrap" id="st-canvas">' + canvasSlotsHtml(plan) + '</div>';
  // 理由与缺失提示
  html += '<div class="card plan-summary" style="padding:14px">';
  if(plan.reasons.length){
    html += '<div class="field-label" style="margin:0 0 4px">推荐理由</div><ul class="reason-list">';
    plan.reasons.forEach(function(r){ html += '<li>' + esc(r) + '</li>'; });
    html += '</ul>';
  }
  if(plan.missing.length){
    html += '<div class="missing-list">衣橱中没有符合条件的：' +
      plan.missing.map(function(s){ return SLOT_LABEL[s]; }).join('、') + '</div>';
  }
  html += '</div>';
  html += '<div class="style-actions">' +
    '<button type="button" class="btn btn-primary btn-block" id="st-save-wear">' +
      icon('check') + '保存为今日穿搭</button>' +
    '<div class="row">' +
      '<button type="button" class="btn btn-outline" id="st-save-plan">' + icon('note') + '仅保存方案</button>' +
      '<button type="button" class="btn btn-outline" id="st-clear">' + icon('refresh') + '清空重选</button>' +
    '</div>' +
    '<div class="row">' +
      '<button type="button" class="btn btn-outline" id="st-png">' + icon('download') + '导出高清 PNG</button>' +
      '<button type="button" class="btn btn-outline" id="st-snapshot">' + icon('note') + '导出快照 JSON</button>' +
    '</div>' +
    '<div class="row">' +
      '<button type="button" class="btn btn-ghost" id="st-eval-canvas">' + icon('star') + 'AI 评价画布</button>' +
      '<button type="button" class="btn btn-ghost" id="st-eval-tryon">' + icon('camera') + '评价试穿照</button>' +
    '</div>' +
    '<div class="row">' +
      '<button type="button" class="btn btn-primary btn-block" id="st-look">' +
        icon('star') + 'AI 生成上身效果图（按张计费）</button>' +
    '</div></div>';
  return html;
}

/** 画布 7 槽位 HTML，坐标取自 SLOT_LAYOUT */
function canvasSlotsHtml(plan){
  var html = '';
  SLOT_ORDER.forEach(function(slot){
    var box = SLOT_LAYOUT[slot];
    var posStyle = 'left:' + box.x + '%;top:' + box.y + '%;width:' + box.w + '%;height:' + box.h + '%';
    html += '<div class="slot" style="' + posStyle + '">';
    var it = plan.slots[slot];
    if(!it){
      html += '<div class="slot-empty"><span class="se-label">' + SLOT_LABEL[slot] + '</span>' +
        '<button type="button" class="se-add" data-slot="' + slot + '" data-act="pick">手动添加</button></div>';
    }else{
      var conflicts = conflictInfo(it, currentReq());
      var imgUrl = urlFor(it.photos.front.thumb);
      styleState.urls.push(imgUrl);
      html += '<div class="slot-card' + (conflicts.length ? ' conflict' : '') + '">' +
        '<img src="' + imgUrl + '" alt="' + esc(it.name) + '">' +
        '<span class="slot-name">' + esc(it.name) + '</span>' +
        '<span class="slot-actions">' +
          '<button type="button" class="slot-btn" data-slot="' + slot + '" data-act="swap" title="换一件">' + icon('swap') + '</button>' +
          '<button type="button" class="slot-btn" data-slot="' + slot + '" data-act="pick" title="手动选择">' + icon('edit') + '</button>' +
          '<button type="button" class="slot-btn" data-slot="' + slot + '" data-act="score" title="打分明细">' + icon('note') + '</button>' +
        '</span></div>';
    }
    html += '</div>';
  });
  return html;
}
