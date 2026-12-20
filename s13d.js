
/** 删除记录（二次确认） */
function onDeleteLog(id){
  confirmModal({
    title:'删除记录',
    message:'删除后不可恢复，统计数据也会同步变化，确定删除？',
    confirmText:'删除', danger:true
  }).then(function(ok){
    if(!ok) return;
    dbDelete('wearLogs', id).then(function(){
      state.logs = state.logs.filter(function(l){ return l.id !== id; });
      toast('记录已删除');
      renderLogs();
    }).catch(function(e){ toast('删除失败：' + (e.message || e), true); });
  });
}

/** 空白记录草稿 */
function blankLogDraft(){
  return {
    date:todayStr(), wornIds:[], occasion:'',
    conditionAfter:'', problems:'', favoriteThatDay:null, note:''
  };
}
