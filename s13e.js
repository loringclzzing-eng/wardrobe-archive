/**
 * 渲染补记 / 编辑记录表单
 * @param {string|null} editId 编辑时的记录 id；补记时为 null
 */
function renderLogForm(editId){
  logFormUrls = [];
  var app = document.getElementById('app');
  var draft;
  if(editId){
    var old = state.logs.find(function(l){ return l.id === editId; });
    if(!old){ location.hash = '#/logs'; return; }
    draft = {
      date:old.date, wornIds:old.wornItems.slice(),
      occasion:old.occasion || '', conditionAfter:old.conditionAfter || '',
      problems:old.problems || '', favoriteThatDay:old.favoriteThatDay || null,
      note:old.note || ''
    };
  }else{
    draft = blankLogDraft();
  }
  var selectable = state.items.filter(function(it){ return it.status !== '退役'; });
  var html = `<div class='logs-layout'><div class='card' style='padding:15px'>` +
    `<div class='field-label'>日期</div>` +
      `<input type='date' class='input' id='lf-date' value='` + esc(draft.date) + `'>` +
    `<div class='field-label'>穿着的服装（至少 1 件）</div>` +
      `<div class='select-grid' id='lf-items'>` +
        selectable.map(function(it){
          var u = urlFor(it.photos.front.thumb);
          logFormUrls.push(u);
          var sel = draft.wornIds.indexOf(it.id) !== -1;
          return `<button type='button' class='select-item` + (sel ? ' selected' : '') +
            `' data-item-id='` + esc(it.id) + `'>` +
            `<img src='` + u + `'><span class='si-name'>` + esc(it.name) + `</span></button>`;
        }).join('') +
      `</div>` +
    `<div class='field-label'>场合</div>` +
      optionChips('lf-occasion', OCCASIONS, draft.occasion) +
    `<div class='field-label'>穿后成色（可选）</div>` +
      optionChips('lf-condition', CONDITIONS, draft.conditionAfter) +
    `<div class='field-label'>当天感受（可选）</div>` +
      `<div class='star-row' id='lf-stars'>` + starButtonsHtml(draft.favoriteThatDay || 0) + `</div>` +
    `<div class='field-label'>发现的问题（可选）</div>` +
      `<textarea class='textarea' id='lf-problems' rows='2' maxlength='120' placeholder='如磨脚、起球、污渍'>` +
        esc(draft.problems) + `</textarea>` +
    `<div class='field-label'>备注（可选）</div>` +
      `<textarea class='textarea' id='lf-note' rows='2' maxlength='120'>` + esc(draft.note) + `</textarea>` +
    `<div style='display:flex;gap:9px;margin-top:16px'>` +
      `<button type='button' class='btn btn-outline' id='lf-cancel' style='flex:1'>取消</button>` +
      `<button type='button' class='btn btn-primary' id='lf-save' style='flex:2'>保存记录</button>` +
    `</div></div></div>`;
  app.innerHTML = html;
  bindLogForm(draft, editId);
}
