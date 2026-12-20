/** 视觉模型配置卡片 HTML（评价画布 / 试穿照） */
function visionConfigHtml(){
  var cfg = migrateAiConfig(state.settings.aiConfig);
  return '<div class="field-label">视觉接口地址 BaseURL</div>' +
    '<input class="input" id="s-vision-baseurl" type="text" value="' +
      esc(cfg.visionBaseURL) + '" autocapitalize="off" spellcheck="false">' +
    '<div class="field-label">视觉模型名</div>' +
    '<input class="input" id="s-vision-model" type="text" value="' +
      esc(cfg.visionModel) + '" autocapitalize="off" spellcheck="false">' +
    '<div class="field-label">视觉 API Key（仅存本机）</div>' +
    '<input class="input" id="s-vision-key" type="password" value="' +
      esc(cfg.visionApiKey) + '" autocapitalize="off" spellcheck="false">' +
    '<button type="button" class="btn btn-primary btn-block" style="margin-top:14px" id="s-vision-save">保存视觉配置</button>' +
    '<div class="note-box" style="margin-top:12px">视觉模型用于评价画布搭配或真人试穿照，仅在主动点击时调用。\n可与文本推荐使用同一服务商的 Key；豆包视觉模型需填写方舟接入点 ID。</div>';
}

/** 生图模型配置卡片 HTML（上身效果图） */
function imageConfigHtml(){
  var cfg = migrateAiConfig(state.settings.aiConfig);
  return '<div class="field-label">生图接口地址 BaseURL</div>' +
    '<input class="input" id="s-image-baseurl" type="text" value="' +
      esc(cfg.imageBaseURL) + '" autocapitalize="off" spellcheck="false">' +
    '<div class="field-label">生图模型名</div>' +
    '<input class="input" id="s-image-model" type="text" value="' +
      esc(cfg.imageModel) + '" autocapitalize="off" spellcheck="false">' +
    '<div class="field-label">生图 API Key（仅存本机）</div>' +
    '<input class="input" id="s-image-key" type="password" value="' +
      esc(cfg.imageApiKey) + '" autocapitalize="off" spellcheck="false">' +
    '<button type="button" class="btn btn-primary btn-block" style="margin-top:14px" id="s-image-save">保存生图配置</button>' +
    '<div class="note-box" style="margin-top:12px">上身效果图按张计费，仅成功出图才收费；生成图为风格灵感，无法 1:1 还原真实单品。\n豆包生图模型名填写方舟模型 ID，如 doubao-seedream-5-0。</div>';
}

/** 统计单元格 HTML */
function statCell(num, label){
  return '<div class="stat-cell"><div class="num">' + num + '</div><div class="lbl">' + esc(label) + '</div></div>';
}

/** 绑定设置页事件 */
function bindSettingsEvents(){
  document.getElementById('s-export').addEventListener('click', exportBackup);
  var importFile = document.getElementById('s-import-file');
  document.getElementById('s-import').addEventListener('click', function(){ importFile.click(); });
  importFile.addEventListener('change', function(){
    if(importFile.files[0]){
      importBackup(importFile.files[0]);
      importFile.value = ''; // 允许再次选择同一文件
    }
  });
  document.getElementById('s-clear').addEventListener('click', clearAll);
  // 持久化申请：成功/失败均刷新状态文案
  document.getElementById('s-persist-btn').addEventListener('click', function(){
    var btn = this;
    btn.disabled = true;
    requestPersistence().then(function(granted){
      btn.disabled = false;
      if(granted){ toast('持久化存储已开启'); }
      else { toast('浏览器未授权，请改用导出备份保障数据', true); }
      refreshPersistStatus();
    });
  });
  bindAiSettings();
  bindVisionSettings();
  bindImageSettings();
}

/** 生图模型配置保存：校验地址与模型名，Key 可留空（本地/自建服务） */
function bindImageSettings(){
  if(!document.getElementById('s-image-card')) return;
  document.getElementById('s-image-save').addEventListener('click', function(){
    var cfg = migrateAiConfig(state.settings.aiConfig);
    cfg.imageBaseURL = document.getElementById('s-image-baseurl').value.trim();
    cfg.imageModel = document.getElementById('s-image-model').value.trim();
    cfg.imageApiKey = document.getElementById('s-image-key').value.trim();
    if(!cfg.imageBaseURL || !cfg.imageModel){
      toast('地址和模型名不能为空', true); return;
    }
    state.settings.aiConfig = cfg;
    saveSettings(state.settings).then(function(){
      toast('生图配置已保存');
    }).catch(function(e){
      toast('保存失败：' + (e.message || e), true);
    });
  });
}

/** 视觉模型配置保存：校验地址与模型名，Key 可留空（本地模型） */
function bindVisionSettings(){
  if(!document.getElementById('s-vision-card')) return;
  document.getElementById('s-vision-save').addEventListener('click', function(){
    var cfg = migrateAiConfig(state.settings.aiConfig);
    cfg.visionBaseURL = document.getElementById('s-vision-baseurl').value.trim();
    cfg.visionModel = document.getElementById('s-vision-model').value.trim();
    cfg.visionApiKey = document.getElementById('s-vision-key').value.trim();
    if(!cfg.visionBaseURL || !cfg.visionModel){
      toast('地址和模型名不能为空', true); return;
    }
    state.settings.aiConfig = cfg;
    saveSettings(state.settings).then(function(){
      toast('视觉配置已保存');
    }).catch(function(e){
      toast('保存失败：' + (e.message || e), true);
    });
  });
}

/** 模型配置交互：服务商联动 + 保存到设置仓库 */
function bindAiSettings(){
  if(!document.getElementById('s-ai-card')) return;
  var providers = document.getElementById('s-ai-providers');
  // 选预设：联动填充地址与首个模型名
  providers.addEventListener('click', function(e){
    var b = e.target.closest('.ai-provider');
    if(!b) return;
    var key = b.getAttribute('data-provider');
    var preset = TEXT_PROVIDER_PRESETS[key];
    providers.querySelectorAll('.ai-provider').forEach(function(x){
      x.classList.toggle('active', x === b);
    });
    document.getElementById('s-ai-baseurl').value = preset.baseURL;
    if(preset.models[0]) document.getElementById('s-ai-model').value = preset.models[0];
  });
  // 保存：读取表单写回配置，保存即启用
  document.getElementById('s-ai-save').addEventListener('click', function(){
    var cfg = migrateAiConfig(state.settings.aiConfig);
    var active = document.querySelector('#s-ai-providers .ai-provider.active');
    cfg.textProvider = active ? active.getAttribute('data-provider') : cfg.textProvider;
    cfg.baseURL = document.getElementById('s-ai-baseurl').value.trim();
    cfg.model = document.getElementById('s-ai-model').value.trim();
    cfg.apiKey = document.getElementById('s-ai-key').value.trim();
    cfg.timeoutMs = Math.max(2000,
      parseInt(document.getElementById('s-ai-timeout').value, 10) || 12000);
    if(!cfg.baseURL || !cfg.model){ toast('地址和模型名不能为空', true); return; }
    cfg.enabled = true;
    state.settings.aiConfig = cfg;
    saveSettings(state.settings).then(function(){ toast('模型配置已保存并启用'); })
      .catch(function(e){ toast('保存失败：' + (e.message || e), true); });
  });
}
