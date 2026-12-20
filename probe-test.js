function logCardHtml(log){
  var h = '<button data-id="' + esc(log.id) + '">' + icon('edit') + '</button>';
  return h;
}
