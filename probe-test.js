
/** 单条记录卡片 HTML */
function logCardHtml(log){
  var html = '<button type="button" class="icon-btn" data-log-act="edit" data-log-id="' + esc(log.id) + '">' + icon('edit') + '</button>';
  return html;
}
