
/** 单条记录卡片 HTML */
function logCardHtml(log){
  var names = log.wornItems.map(function(id){
    var it = findItemById(id);
    return it ? it.name : '（已删除单品）';
  });
  return names;
}
