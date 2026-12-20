function logCardHtml(log){
  var h = '<button type="button" class="icon-btn" data-log-act="edit" data-log-id="' + esc(log.id) + '">' + icon('edit') + '</button>';
  return h;
}
