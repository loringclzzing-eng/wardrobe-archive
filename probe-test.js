function logCardHtml(log){
  var h = '<button type="button" class="icon-btn" data-id="' + esc(log.id) + '">' + icon('edit') + '</button>';
  return h;
}
