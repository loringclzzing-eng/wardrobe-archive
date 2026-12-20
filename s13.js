/** 圆角矩形路径工具（兼容不支持 ctx.roundRect 的浏览器） */
function roundRectPath(ctx, x, y, w, h, r){
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * 导出搭配快照 JSON：含需求文本、方案标签与缩略图 base64，
 * 供后续 AI 上身效果图生成使用（V1 不实现 AI 生图，仅预留数据）
 */
function exportSnapshot(){
  var plan = styleState.plans[styleState.planIndex];
  if(!hasAnyItem(plan)){ toast('请至少选择一件服装', true); return; }
  var slotJobs = SLOT_ORDER.map(function(slot){
    var it = plan.slots[slot];
    if(!it) return Promise.resolve(null);
    return blobToBase64(it.photos.front.thumb).then(function(b64){
      return {
        slot:slot, clothingId:it.id, name:it.name,
        category:it.category, color:it.color,
        occasions:it.occasions || [], seasons:it.seasons || [],
        thumbBase64:b64
      };
    });
  });
  Promise.all(slotJobs).then(function(slotList){
    var payload = {
      type:'wardrobe-snapshot',
      dataVersion:DATA_VERSION,
      exportedAt:new Date().toISOString(),
      requirement:{
        date:styleState.req.date,
        occasion:styleState.req.occasion,
        season:styleState.req.season,
        styleNote:styleState.req.styleNote
      },
      score:plan.score,
      reasons:plan.reasons,
      missing:plan.missing,
      slots:slotList.filter(Boolean)
    };
    var blob = new Blob([JSON.stringify(payload, null, 2)], {type:'application/json'});
    downloadBlob('搭配快照_' + styleState.req.date + '.json', blob);
    toast('搭配快照已导出');
  });
}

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

/** 单条记录卡片 HTML */
function logCardHtml(log){
  var names = log.wornItems.map(function(id){
    var it = findItemById(id);
    return it ? it.name : '（已删除单品）';
  });
  var html = '<div class="card log-card">' +
    '<div class="log-head">' +
      '<span class="log-date">' + icon('calendar') + esc(log.date) + '</span>' +
      '<span class="log-actions">' +
        '<button type="button" class="icon-btn" data-log-act="edit" data-log-id="' + esc(log.id) + '">' + icon('edit') + '</button>' +
        '<button type="button" class="icon-btn danger" data-log-act="del" data-log-id="' + esc(log.id) + '">' + icon('trash') + '</button>' +
      '</span></div>' +
    '<span class="log-items">' +
      names.map(function(n){ return '<span class="log-item-chip">' + esc(n) + '</span>'; }).join('') +
    '</span>';
  var meta = [];
  if(log.occasion) meta.push('场合：' + log.occasion);
  if(log.conditionAfter) meta.push('穿后成色：' + log.conditionAfter);
  if(log.favoriteThatDay) meta.push('感受：' + log.favoriteThatDay + ' 分');
  if(meta.length){
    html += '<span class="log-meta">' + meta.map(esc).join(' · ') + '</span>';
  }
  if(log.problems) html += '<div class="log-problem">问题：' + esc(log.problems) + '</div>';
  if(log.note) html += '<div class="note-box">' + esc(log.note) + '</div>';
  return html + '</div>';
}

/** 按 id 查找服装 */
function findItemById(id){
  return state.items.find(function(it){ return it.id === id; });
}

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
  var html = '<div class="logs-layout"><div class="card" style="padding:15px">' +
    '<div class="field-label">日期</div>' +
      '<input type="date" class="input" id="lf-date" value="' + esc(draft.date) + '">' +
    '<div class="field-label">穿着的服装（至少 1 件）</div>' +
      '<div class="select-grid" id="lf-items">' +
        selectable.map(function(it){
          var u = urlFor(it.photos.front.thumb);
          logFormUrls.push(u);
          var sel = draft.wornIds.indexOf(it.id) !== -1;
          return '<button type="button" class="select-item' + (sel ? ' selected' : '') +
            '" data-item-id="' + esc(it.id) + '">' +
            '<img src="' + u + '"><span class="si-name">' + esc(it.name) + '</span></button>';
        }).join('') +
      '</div>' +
    '<div class="field-label">场合</div>' +
      optionChips('lf-occasion', OCCASIONS, draft.occasion) +
    '<div class="field-label">穿后成色（可选）</div>' +
      optionChips('lf-condition', CONDITIONS, draft.conditionAfter) +
    '<div class="field-label">当天感受（可选）</div>' +
      '<div class="star-row" id="lf-stars">' + starButtonsHtml(draft.favoriteThatDay || 0) + '</div>' +
    '<div class="field-label">发现的问题（可选）</div>' +
      '<textarea class="textarea" id="lf-problems" rows="2" maxlength="120" placeholder="如磨脚、起球、污渍">' +
        esc(draft.problems) + '</textarea>' +
    '<div class="field-label">备注（可选）</div>' +
      '<textarea class="textarea" id="lf-note" rows="2" maxlength="120">' + esc(draft.note) + '</textarea>' +
    '<div style="display:flex;gap:9px;margin-top:16px">' +
      '<button type="button" class="btn btn-outline" id="lf-cancel" style="flex:1">取消</button>' +
      '<button type="button" class="btn btn-primary" id="lf-save" style="flex:2">保存记录</button>' +
    '</div></div></div>';
  app.innerHTML = html;
  bindLogForm(draft, editId);
}
