
/* ===== 模块 14：穿搭记录视图（列表 / 补记 / 编辑 / 删除） ===== */

// 记录表单页产生的 blob URL
var logFormUrls = [];

/** 渲染记录列表 */
function renderLogs(){
  logFormUrls = [];
  var app = document.getElementById('app');
  var logs = state.logs.slice().sort(function(a, b){
    return (b.date || '').localeCompare(a.date || '');
  });
  var html = '<div class="logs-layout">' +
    '<button type="button" class="btn btn-primary btn-block" id="lg-add" style="margin-bottom:10px">' +
      icon('plus') + '补记穿搭</button>' +
    '<a class="btn btn-outline btn-block" href="#/stats" style="margin-bottom:14px">' +
      icon('star') + '查看统计与退役建议</a>';
  if(logs.length === 0){
    html += '<div class="placeholder-view"><div class="empty-mark">' + icon('note') + '</div>' +
      '<h3>还没有穿搭记录</h3>' +
      '<p style="color:var(--sub);font-size:13.5px;margin-top:6px">保存第一套搭配，或点上方按钮补记。</p></div>';
  }else{
    logs.forEach(function(log){ html += logCardHtml(log); });
  }
  html += '</div>';
  app.innerHTML = html;

  document.getElementById('lg-add').addEventListener('click', function(){
    location.hash = '#/lognew';
  });
  app.querySelectorAll('[data-log-act]').forEach(function(btn){
    btn.addEventListener('click', function(){
      var id = btn.getAttribute('data-log-id');
      if(btn.getAttribute('data-log-act') === 'edit'){
        location.hash = '#/logedit/' + id;
      }else{
        onDeleteLog(id);
      }
    });
  });
}
