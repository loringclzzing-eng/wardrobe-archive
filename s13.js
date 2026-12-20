/** 圆角矩形路径工具（兼容不支持 ctx.roundRect 的浏览器） */
function roundRectPath(ctx, x, y, w, h, r){
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * 导出搭配快照 JSON：含需求文本、方案标签与缩略图 base64，
 * 供后续 AI 上身效果图生成使用（V1 不实现 AI 生图，仅预留数据）
 */
function exportSnapshot(){
  var plan = styleState.plans[styleState.planIndex];
  if(!hasAnyItem(plan)){ toast('请至少选择一件服装', true); return; }
  var slotJobs = SLOT_ORDER.map(function(slot){
    var it = plan.slots[slot];
    if(!it) return Promise.resolve(null);
    return blobToBase64(it.photos.front.thumb).then(function(b64){
      return {
        slot:slot, clothingId:it.id, name:it.name,
        category:it.category, color:it.color,
        occasions:it.occasions || [], seasons:it.seasons || [],
        thumbBase64:b64
      };
    });
  });
  Promise.all(slotJobs).then(function(slotList){
    var payload = {
      type:'wardrobe-snapshot',
      dataVersion:DATA_VERSION,
      exportedAt:new Date().toISOString(),
      requirement:{
        date:styleState.req.date,
        occasion:styleState.req.occasion,
        season:styleState.req.season,
        styleNote:styleState.req.styleNote
      },
      score:plan.score,
      reasons:plan.reasons,
      missing:plan.missing,
      slots:slotList.filter(Boolean)
    };
    var blob = new Blob([JSON.stringify(payload, null, 2)], {type:'application/json'});
    downloadBlob('搭配快照_' + styleState.req.date + '.json', blob);
    toast('搭配快照已导出');
  });
}
