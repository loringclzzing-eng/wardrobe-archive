/** 打开单品打分明细弹层，展示引擎为什么选它（手动选择的单品如实标注） */
function openScoreDetail(slot){
  var plan = styleState.plans[styleState.planIndex];
  var it = plan.slots[slot];
  if(!it) return;
  var scoreRec = plan.slotScores ? plan.slotScores[slot] : null;
  var root = document.getElementById('modal-root');
  var mask = document.createElement('div');
  mask.className = 'picker-mask';
  // 五维展示顺序与权重表一致
  var dims = [
    ['场合匹配','occasion'],['季节匹配','season'],['频次均衡','balance'],
    ['喜爱度','favorite'],['颜色协调','color']
  ];
  var bodyHtml;
  if(!scoreRec){
    bodyHtml = '<div class="note-box">该单品为手动选择，未参与引擎打分。</div>';
  }else{
    bodyHtml = dims.map(function(d){
      var pct = Math.round(scoreRec.raw[d[1]] * 100);
      return '<div class="score-dim"><span class="sd-label">' + d[0] + '</span>' +
        '<span class="sd-bar"><span style="width:' + pct + '%"></span></span>' +
        '<span class="sd-pct">' + pct + '</span></div>';
    }).join('');
  }
  var conflicts = conflictInfo(it, currentReq());
  var conflictHtml = conflicts.length ?
    '<div class="missing-list" style="margin-top:12px">冲突提示：' +
      conflicts.map(esc).join('、') + '</div>' : '';
  mask.innerHTML =
    '<div class="picker" role="dialog" aria-modal="true">' +
      '<div class="picker-head"><span class="picker-title">' + esc(it.name) +
        (scoreRec ? '（' + scoreRec.total + ' 分）' : '') + '</span>' +
        '<button type="button" class="picker-close" data-picker-close>' + icon('close') + '</button>' +
      '</div>' + bodyHtml + conflictHtml +
      '<div class="note-box" style="margin-top:12px">总分由五个维度按权重加权计算；同样的需求与衣橱，结果始终一致，不是随机抽取。</div>' +
    '</div>';
  mask.addEventListener('click', function(e){
    if(e.target === mask || e.target.closest('[data-picker-close]')) mask.remove();
  });
  root.appendChild(mask);
}

/** 把当前画布方案转换为 Outfit 记录（slots 存服装 id） */
function buildOutfitRec(plan){
  var slotIds = {};
  SLOT_ORDER.forEach(function(slot){
    if(plan.slots[slot]) slotIds[slot] = plan.slots[slot].id;
  });
  var nowIso = new Date().toISOString();
  return {
    id:uid('o'),
    date:styleState.req.date,
    occasion:styleState.req.occasion,
    season:styleState.req.season,
    styleNote:styleState.req.styleNote,
    slots:slotIds,
    source:styleState.source === 'manual' ? 'manual' : 'rule',
    reasons:plan.reasons,
    note:'',
    createdAt:nowIso, updatedAt:nowIso
  };
}

/** 方案中是否至少有一件服装 */
function hasAnyItem(plan){
  return SLOT_ORDER.some(function(slot){ return !!plan.slots[slot]; });
}

/** 仅保存方案到 outfits 仓库 */
function onSavePlan(){
  var plan = styleState.plans[styleState.planIndex];
  if(!hasAnyItem(plan)){ toast('请至少选择一件服装', true); return; }
  var rec = buildOutfitRec(plan);
  dbPut('outfits', rec).then(function(){
    state.outfits.push(rec);
    toast('方案已保存');
  }).catch(function(e){ toast('保存失败：' + (e.message || e), true); });
}

/** 保存为今日穿搭：同时写 Outfit 与 WearLog */
function onSaveWear(){
  var plan = styleState.plans[styleState.planIndex];
  if(!hasAnyItem(plan)){ toast('请至少选择一件服装', true); return; }
  var rec = buildOutfitRec(plan);
  var wornItems = [];
  SLOT_ORDER.forEach(function(slot){
    if(plan.slots[slot]) wornItems.push(plan.slots[slot].id);
  });
  var logRec = {
    id:uid('l'), outfitId:rec.id,
    date:styleState.req.date, wornItems:wornItems,
    occasion:styleState.req.occasion,
    conditionAfter:'', problems:'', favoriteThatDay:null,
    note:styleState.req.styleNote,
    createdAt:new Date().toISOString(), updatedAt:new Date().toISOString()
  };
  dbPut('outfits', rec).then(function(){
    return dbPut('wearLogs', logRec);
  }).then(function(){
    state.outfits.push(rec);
    state.logs.push(logRec);
    toast('已保存今日穿搭');
    renderStyle();
  }).catch(function(e){ toast('保存失败：' + (e.message || e), true); });
}

/** 清空重选（需二次确认，不影响衣橱数据） */
function onClear(){
  confirmModal({
    title:'清空重选',
    message:'将清除当前需求与全部方案，衣橱中的服装不受影响。',
    confirmText:'清空', danger:true
  }).then(function(ok){
    if(!ok) return;
    styleState.req = {date:todayStr(), occasion:'', season:'', styleNote:''};
    styleState.plans = [];
    styleState.planIndex = 0;
    styleState.swapHistory = {};
    renderStyle();
  });
}

/* ---- 高清 PNG 与搭配快照导出（方案 3.2 / 8） ---- */

/** 把 Blob 加载为 HTMLImageElement，失败时 reject 由调用方兜底 */
function loadImageFromBlob(blob){
  return new Promise(function(resolve, reject){
    var img = new Image();
    img.onload = function(){ resolve(img); };
    img.onerror = function(){ reject(new Error('图片加载失败')); };
    img.src = URL.createObjectURL(blob);
  });
}

/**
 * 按 contain 规则绘制图片（保持比例，完整显示在矩形内，居中）
 */
function drawContain(ctx, img, x, y, w, h){
  var imgRatio = img.width / img.height;
  var boxRatio = w / h;
  var dw, dh;
  if(imgRatio > boxRatio){ dw = w; dh = w / imgRatio; }
  else { dh = h; dw = h * imgRatio; }
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

/** 导出当前方案为 1200×1600 高清 PNG（2 倍分辨率，原生 canvas 离屏合成） */
function exportPng(){
  var plan = styleState.plans[styleState.planIndex];
  if(!hasAnyItem(plan)){ toast('请至少选择一件服装', true); return; }
  // 合成逻辑复用 composePlanCanvas，导出与 AI 评价共用同一画面
  composePlanCanvas(plan, styleState.planIndex, styleState.req).then(function(canvas){
    canvas.toBlob(function(blob){
      downloadBlob('衣橱搭配_' + styleState.req.date + '.png', blob);
      toast('高清 PNG 已导出');
    }, 'image/png');
  });
}

/**
 * 离屏合成方案画布（1200×1600），导出 PNG 与 AI 视觉评价共用
 * @param {Object} plan 方案
 * @param {number} planIndex 方案序号（标题用）
 * @param {Object} req 需求（日期/场合/季节）
 * @returns {Promise<HTMLCanvasElement>}
 */
function composePlanCanvas(plan, planIndex, req){
  var W = 1200, H = 1600, TITLE_H = 150; // 顶部标题区高度
  var canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  var ctx = canvas.getContext('2d');

  // 先异步加载全部已选单品图；任一失败以 null 兜底，不阻塞合成
  var imageJobs = SLOT_ORDER.map(function(slot){
    var it = plan.slots[slot];
    if(!it) return Promise.resolve({slot:slot, it:null, img:null});
    return loadImageFromBlob(it.photos.front.full)
      .then(function(img){ return {slot:slot, it:it, img:img}; })
      .catch(function(){ return {slot:slot, it:it, img:null}; });
  });

  return Promise.all(imageJobs).then(function(results){
    // 背景：与页面画布一致的纸感渐变
    var grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#FBFAF7');
    grad.addColorStop(1, '#F2EFE8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // 标题区：方案名 + 日期 + 场合
    ctx.fillStyle = '#1C262B';
    ctx.font = 'bold 30px sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('衣橱搭配 · 方案 ' + (planIndex + 1), 40, 52);
    ctx.font = '18px sans-serif';
    ctx.fillStyle = '#6A7072';
    var subParts = ['日期：' + req.date];
    if(req.occasion) subParts.push('场合：' + req.occasion);
    if(req.season) subParts.push('季节：' + req.season);
    ctx.fillText(subParts.join('    '), 40, 102);
    // 标题区分隔线
    ctx.strokeStyle = '#E3DED4';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(40, 135); ctx.lineTo(W - 40, 135); ctx.stroke();

    // 槽位：百分比坐标映射到标题区下方的内容区
    var contentH = H - TITLE_H;
    results.forEach(function(r){
      if(!r.it) return;
      var box = SLOT_LAYOUT[r.slot];
      var x = box.x / 100 * W;
      var y = TITLE_H + box.y / 100 * contentH;
      var bw = box.w / 100 * W;
      var bh = box.h / 100 * contentH;
      // 卡片底框
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#E3DED4';
      ctx.lineWidth = 1.5;
      roundRectPath(ctx, x, y, bw, bh, 10);
      ctx.fill(); ctx.stroke();
      // 图片占卡片上部 76%，名称占下部
      var imgH = bh * 0.76;
      if(r.img){
        drawContain(ctx, r.img, x + 6, y + 6, bw - 12, imgH - 6);
      }else{
        // 图片缺失：中性占位色块（方案 3.2 要求）
        ctx.fillStyle = '#EDEAE3';
        roundRectPath(ctx, x + 6, y + 6, bw - 12, imgH - 6, 8);
        ctx.fill();
      }
      ctx.fillStyle = '#1C262B';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(r.it.name, x + bw / 2, y + imgH + (bh - imgH) / 2, bw - 12);
      ctx.textAlign = 'start';
    });
    return canvas;
  });
}
