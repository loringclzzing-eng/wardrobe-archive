/** 当前需求的引擎规范化结构 */
function currentReq(){ return normalizeReq(styleState.req, state.settings); }

/** 绑定搭配页全部事件 */
function bindStyleEvents(){
  var dateEl = document.getElementById('st-date');
  dateEl.addEventListener('change', function(){ styleState.req.date = this.value; });
  var noteEl = document.getElementById('st-note');
  noteEl.addEventListener('input', function(){ styleState.req.styleNote = this.value; });

  // 胶囊组：点击切换选中值
  document.querySelectorAll('.chip-row').forEach(function(row){
    var group = row.getAttribute('data-group');
    row.addEventListener('click', function(e){
      var btn = e.target.closest('.chip');
      if(!btn) return;
      var val = btn.getAttribute('data-val');
      if(group === 'st-occasion') styleState.req.occasion = val;
      if(group === 'st-season') styleState.req.season = val;
      row.querySelectorAll('.chip').forEach(function(c){
        c.classList.toggle('active', c === btn);
      });
    });
  });

  document.getElementById('st-generate').addEventListener('click', onGenerate);
  var aiBtn = document.getElementById('st-ai');
  if(aiBtn) aiBtn.addEventListener('click', onAiGenerate);

  // 画布事件委托：换一件 / 手动选择
  var canvas = document.getElementById('st-canvas');
  if(canvas){
    canvas.addEventListener('click', function(e){
      var btn = e.target.closest('[data-act]');
      if(!btn) return;
      var slot = btn.getAttribute('data-slot');
      if(btn.getAttribute('data-act') === 'swap') onSwap(slot);
      if(btn.getAttribute('data-act') === 'pick') openPicker(slot);
      if(btn.getAttribute('data-act') === 'score') openScoreDetail(slot);
    });
  }
  // 方案切换
  document.querySelectorAll('.plan-tab').forEach(function(tab){
    tab.addEventListener('click', function(){
      styleState.planIndex = Number(this.getAttribute('data-plan'));
      renderStyle();
    });
  });
  var saveWear = document.getElementById('st-save-wear');
  if(saveWear) saveWear.addEventListener('click', onSaveWear);
  var savePlan = document.getElementById('st-save-plan');
  if(savePlan) saveWear.addEventListener('click', onSaveWear);
  var savePlan = document.getElementById('st-save-plan');
  if(savePlan) savePlan.addEventListener('click', onSavePlan);
  var clearBtn = document.getElementById('st-clear');
  if(clearBtn) clearBtn.addEventListener('click', onClear);
  var pngBtn = document.getElementById('st-png');
  if(pngBtn) pngBtn.addEventListener('click', exportPng);
  var snapshotBtn = document.getElementById('st-snapshot');
  if(snapshotBtn) snapshotBtn.addEventListener('click', exportSnapshot);
  var evalCanvasBtn = document.getElementById('st-eval-canvas');
  if(evalCanvasBtn) evalCanvasBtn.addEventListener('click', onEvaluateCanvas);
  var evalTryonBtn = document.getElementById('st-eval-tryon');
  if(evalTryonBtn) evalTryonBtn.addEventListener('click', onEvaluateTryOn);
  var lookBtn = document.getElementById('st-look');
  if(lookBtn) lookBtn.addEventListener('click', onGenerateLook);
}

/** 生成搭配：调用引擎输出 Top 3 */
function onGenerate(){
  if(!styleState.req.date){ toast('请选择日期', true); return; }
  styleState.plans = generateOutfits(state.items, state.logs, styleState.req, state.settings);
  styleState.planIndex = 0;
  styleState.swapHistory = {};
  styleState.source = 'rule';
  renderStyle();
  toast('已生成 3 套搭配方案');
}

/** AI 生成：先显示候选件数与预估用量，确认后调用，失败自动回退 */
function onAiGenerate(){
  var cfg = migrateAiConfig(state.settings.aiConfig);
  if(!cfg.baseURL || !cfg.model){
    toast('请先在设置中配置模型服务', true);
    return;
  }
  var req = currentReq();
  var snapshot = buildWardrobeSnapshot(state.items, req);
  if(snapshot.counts === 0){
    toast('没有符合需求的候选单品', true);
    return;
  }
  var preset = TEXT_PROVIDER_PRESETS[cfg.textProvider];
  var isLocal = preset && preset.kind === 'local';
  var estimateTokens = Math.round(snapshot.counts * 90 + 900);
  var msg = (isLocal ? '本地模型，不产生云端费用。
' : '云端调用，搭配标签将发送至服务商。
') +
    '候选单品 ' + snapshot.counts + ' 件，预估输入约 ' + estimateTokens + ' token，确认调用？';
  confirmModal({title:'AI 生成搭配', message:msg, confirmText:'确认调用'}).then(function(ok){
    if(!ok) return;
    var btn = document.getElementById('st-ai');
    btn.disabled = true;
    btn.textContent = 'AI 思考中…';
    aiRecommend(styleState.req).then(function(result){
      styleState.plans = result.plans;
      styleState.planIndex = 0;
      styleState.swapHistory = {};
      renderStyle();
      if(result.fallback){
        var fb = document.getElementById('st-fallback');
        if(fb){ fb.textContent = result.fallback; fb.style.color = 'var(--danger)'; }
        toast(result.fallback, true);
      }else{
        toast('AI 方案已生成');
      }
    });
  });
}

/** 槽位「换一件」：沿用过滤条件，排除已展示单品，候选耗尽后循环 */
function onSwap(slot){
  var plan = styleState.plans[styleState.planIndex];
  var req = currentReq();
  var ctx = buildContext(state.items, state.logs, req);
  var baseColor = plan.slots.top ? plan.slots.top.color : '';
  if(!styleState.swapHistory[slot]){
    styleState.swapHistory[slot] = plan.slots[slot] ? [plan.slots[slot].id] : [];
  }
  var ranked = rankCandidates(slot, state.items, req, ctx,
    baseColor, styleState.swapHistory[slot]);
  if(ranked.length === 0){
    // 全部候选已展示：重置历史，回到排名第一
    styleState.swapHistory[slot] = [];
    ranked = rankCandidates(slot, state.items, req, ctx, baseColor, []);
    if(ranked.length === 0){ toast('该槽位没有其他候选', true); return; }
  }
  plan.slots[slot] = ranked[0].item;
  styleState.swapHistory[slot].push(plan.slots[slot].id);
  styleState.source = 'manual';
  renderStyle();
}

/**
 * 手动选择弹层：列出该槽位对应品类的全部非退役服装（允许冲突选择）
 */
function openPicker(slot){
  var cats = SLOT_CATEGORIES[slot];
  var candidates = state.items.filter(function(it){
    return cats.indexOf(it.category) !== -1 && it.status !== '退役';
  });
  var root = document.getElementById('modal-root');
  var mask = document.createElement('div');
  mask.className = 'picker-mask';
  var bodyHtml;
  if(candidates.length === 0){
    bodyHtml = '<div class="note-box">衣橱中没有该品类的服装，先去衣橱录入吧</div>';
  }else{
    bodyHtml = '<div class="picker-grid">' + candidates.map(function(it){
      var u = urlFor(it.photos.front.thumb);
      styleState.urls.push(u);
      return '<button type="button" class="picker-item" data-pick-id="' + esc(it.id) + '">' +
        '<img src="' + u + '"><span class="pi-name">' + esc(it.name) + '</span></button>';
    }).join('') + '</div>';
  }
  mask.innerHTML =
    '<div class="picker" role="dialog" aria-modal="true">' +
      '<div class="picker-head"><span class="picker-title">选择' + SLOT_LABEL[slot] + '</span>' +
        '<button type="button" class="picker-close" data-picker-close>' + icon('close') + '</button>' +
      '</div>' + bodyHtml +
    '</div>';
  mask.addEventListener('click', function(e){
    if(e.target === mask || e.target.closest('[data-picker-close]')){
      mask.remove();
      return;
    }
    var itemBtn = e.target.closest('[data-pick-id]');
    if(!itemBtn) return;
    var id = itemBtn.getAttribute('data-pick-id');
    var picked = state.items.find(function(x){ return x.id === id; });
    var plan = styleState.plans[styleState.planIndex];
    plan.slots[slot] = picked;
    var mi = plan.missing.indexOf(slot);
    if(mi !== -1) plan.missing.splice(mi, 1);
    styleState.source = 'manual';
    mask.remove();
    renderStyle();
  });
  root.appendChild(mask);
}
