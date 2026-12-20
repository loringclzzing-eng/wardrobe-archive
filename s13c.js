/** 单条记录卡片 HTML */
function logCardHtml(log){
  var names = log.wornItems.map(function(id){
    var it = findItemById(id);
    return it ? it.name : '（已删除单品）';
  });
  var html = `<div class='card log-card'>` +
    `<div class='log-head'>` +
      `<span class='log-date'>` + icon('calendar') + esc(log.date) + `</span>` +
      `<span class='log-actions'>` +
        `<button type='button' class='icon-btn' data-log-act='edit' data-log-id='` + esc(log.id) + `'>` + icon('edit') + `</button>` +
        `<button type='button' class='icon-btn danger' data-log-act='del' data-log-id='` + esc(log.id) + `'>` + icon('trash') + `</button>` +
      `</span></div>` +
    `<span class='log-items'>` +
      names.map(function(n){ return `<span class='log-item-chip'>` + esc(n) + `</span>`; }).join('') +
    `</span>`;
  var meta = [];
  if(log.occasion) meta.push('场合：' + log.occasion);
  if(log.conditionAfter) meta.push('穿后成色：' + log.conditionAfter);
  if(log.favoriteThatDay) meta.push('感受：' + log.favoriteThatDay + ' 分');
  if(meta.length){
    html += `<span class='log-meta'>` + meta.map(esc).join(' · ') + `</span>`;
  }
  if(log.problems) html += `<div class='log-problem'>问题：` + esc(log.problems) + `</div>`;
  if(log.note) html += `<div class='note-box'>` + esc(log.note) + `</div>`;
  return html + `</div>`;
}
