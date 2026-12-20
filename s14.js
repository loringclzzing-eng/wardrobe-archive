/** 绑定记录表单事件 */
function bindLogForm(draft, editId){
  document.getElementById('lf-date').addEventListener('change', function(){
    draft.date = this.value;
  });
  // 服装多选
  document.getElementById('lf-items').addEventListener('click', function(e){
    var btn = e.target.closest('.select-item');
    if(!btn) return;
    var id = btn.getAttribute('data-item-id');
    var i = draft.wornIds.indexOf(id);
    if(i === -1){
      draft.wornIds.push(id);
      btn.classList.add('selected');
    }else{
      draft.wornIds.splice(i, 1);
      btn.classList.remove('selected');
    }
  });
  // 胶囊组
  document.querySelectorAll('.chip-row').forEach(function(row){
    var group = row.getAttribute('data-group');
    row.addEventListener('click', function(e){
      var btn = e.target.closest('.chip');
      if(!btn) return;
      var val = btn.getAttribute('data-val');
      if(group === 'lf-occasion') draft.occasion = val;
      if(group === 'lf-condition') draft.conditionAfter = val;
      row.querySelectorAll('.chip').forEach(function(c){
        c.classList.toggle('active', c === btn);
      });
    });
  });
  // 感受星：再点一次同分值取消
  document.getElementById('lf-stars').addEventListener('click', function(e){
    var btn = e.target.closest('.star-btn');
    if(!btn) return;
    var v = Number(btn.getAttribute('data-star'));
    var draft.favoriteThatDay = draft.favoriteThatDay === v ? null : v;
    this.innerHTML = starButtonsHtml(draft.favoriteThatDay || 0);
  });
  document.getElementById('lf-problems').addEventListener('input', function(){
    draft.problems = this.value;
  });
  document.getElementById('lf-note').addEventListener('input', function(){
    draft.note = this.value;
  });
  document.getElementById('lf-cancel').addEventListener('click', function(){
    location.hash = '#/logs';
  });
  document.getElementById('lf-save').addEventListener('click', function(){
    onSaveLog(draft, editId);
  });
}

/** 保存记录（新增或更新） */
function onSaveLog(draft, editId){
  if(draft.wornIds.length === 0){ toast('请至少选择一件服装', true); return; }
  if(!draft.date){ toast('请选择日期', true); return; }
  if(editId){
    var old = state.logs.find(function(l){ return l.id === editId; });
    var rec = Object.assign({}, old, {
      date:draft.date, wornItems:draft.wornIds.slice(),
      occasion:draft.occasion, conditionAfter:draft.conditionAfter,
      problems:draft.problems, favoriteThatDay:draft.favoriteThatDay,
      note:draft.note, updatedAt:new Date().toISOString()
    });
    dbPut('wearLogs', rec).then(function(){
      var i = state.logs.findIndex(function(l){ return l.id === editId; });
      state.logs[i] = rec;
      toast('记录已更新');
      location.hash = '#/logs';
    }).catch(function(e){ toast('保存失败：' + (e.message || e), true); });
  }else{
    var recNew = Object.assign(blankLogDraft(), {
      id:uid('l'),
      date:draft.date, wornItems:draft.wornIds.slice(),
      occasion:draft.occasion, conditionAfter:draft.conditionAfter,
      problems:draft.problems, favoriteThatDay:draft.favoriteThatDay,
      note:draft.note,
      createdAt:new Date().toISOString(), updatedAt:new Date().toISOString()
    });
    dbPut('wearLogs', recNew).then(function(){
      state.logs.push(recNew);
      toast('记录已保存');
      location.hash = '#/logs';
    }).catch(function(e){ toast('保存失败：' + (e.message || e), true); });
  }
}

/* ===== 模块 16：模型适配层（OpenAI 兼容：本地 / 云端文本推荐） =====
 * 设计依据产品方案 5.6：统一推荐接口，规则引擎为默认实现与兜底；
 * 本模块只负责文本搭配推荐，视觉评价与生图在后续模块追加。
 */

/**
 * AI 配置默认值（含文本/视觉/生图三组字段；后两组先预留）
 * 旧版只有 enabled/runtime/baseURL/model/useVision/apiKey/timeoutMs，靠迁移函数兼容
 */
function defaultAiConfig(){
  return {
    enabled:false,
    // 文本搭配推荐
    textProvider:'deepseek',
    baseURL:'https://api.deepseek.com',
    model:'deepseek-flash',
    apiKey:'',
    // 视觉评价（后续模块启用）
    visionProvider:'doubao',
    visionBaseURL:'https://ark.cn-beijing.volces.com/api/v3',
    visionModel:'doubao-1.5-vision-lite',
    visionApiKey:'',
    // 生图（后续模块启用）
    imageProvider:'doubao',
    imageBaseURL:'https://ark.cn-beijing.volces.com/api/v3',
    imageModel:'doubao-seedream-5-0',
    imageApiKey:'',
    useVision:false,      // 旧字段保留
    timeoutMs:12000
  };
}

// 文本推荐服务商预设（均提供 OpenAI 兼容 /chat/completions）
var TEXT_PROVIDER_PRESETS = {
  deepseek:{label:'DeepSeek', kind:'cloud',
    baseURL:'https://api.deepseek.com', models:['deepseek-flash','deepseek-v4-pro']},
  doubao:{label:'豆包（火山方舟）', kind:'cloud',
    baseURL:'https://ark.cn-beijing.volces.com/api/v3', models:['doubao-seed-2.1-pro']},
  ollama:{label:'本地 Ollama', kind:'local',
    baseURL:'http://127.0.0.1:11434/v1', models:['']},
  lmstudio:{label:'本地 LM Studio', kind:'local',
    baseURL:'http://127.0.0.1:1234/v1', models:['']},
  custom:{label:'自定义兼容服务', kind:'cloud', baseURL:'', models:['']}
};

/**
 * 配置迁移：旧字段保留并补全新增字段；旧 runtime 映射到 textProvider
 * @param {Object|undefined} cfg
 * @returns {Object} 完整配置
 */
function migrateAiConfig(cfg){
  var d = defaultAiConfig();
  if(!cfg) return d;
  Object.keys(d).forEach(function(k){
    if(cfg[k] !== undefined && cfg[k] !== null) d[k] = cfg[k];
  });
  // 旧版 runtime 映射（仅当旧数据没有 textProvider 时）
  if(cfg.runtime && cfg.textProvider === undefined){
    if(cfg.runtime === 'ollama'){
      d.textProvider = 'ollama';
      d.baseURL = cfg.baseURL || 'http://127.0.0.1:11434/v1';
    }else if(cfg.runtime === 'lmstudio'){
      d.textProvider = 'lmstudio';
      d.baseURL = cfg.baseURL || 'http://127.0.0.1:1234/v1';
    }else{ // openai-compatible / cloud
      d.textProvider = 'custom';
      if(cfg.baseURL) d.baseURL = cfg.baseURL;
    }
  }
  return d;
}

/** 带超时的 fetch：AbortController 到点中止请求 */
function fetchWithTimeout(url, options, timeoutMs){
  var controller = new AbortController();
  var timer = setTimeout(function(){ controller.abort(); }, timeoutMs || 12000);
  options = Object.assign({}, options, {signal:controller.signal});
  return fetch(url, options).finally(function(){ clearTimeout(timer); });
}

/** 单次 chat 调用（useJsonFormat 控制是否带 response_format，兼容不支持的服务） */