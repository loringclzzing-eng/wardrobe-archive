
/** 按 id 查找服装 */
function findItemById(id){
  return state.items.find(function(it){ return it.id === id; });
}
