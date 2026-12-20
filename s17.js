/**
 * 调用图像生成接口（OpenAI 兼容 /images/generations）
 * 优先 b64_json 直接拿图；同时兼容只返回 url 的服务
 * @returns {Promise<string>} 可直接用于 img.src 的地址
 */
function callImageGeneration(cfg, prompt){
  var url = cfg.imageBaseURL.replace(/\/+$/, '') + '/images/generations';
  var headers = {'Content-Type':'application/json'};
  if(cfg.imageApiKey) headers['Authorization'] = 'Bearer ' + cfg.imageApiKey;
  var body = {
    model:cfg.imageModel,
    prompt:prompt,
    size:LOOK_IMAGE_SIZE,
    response_format:'b64_json'
  };
  return fetchWithTimeout(url, {
    method:'POST', headers:headers, body:JSON.stringify(body)
  }, cfg.timeoutMs).then(function(res){
    if(!res.ok){
      return res.text().then(function(t){
        throw new Error('接口返回 ' + res.status + '：' + t.slice(0, 160));
      });
    }
    return res.json();
  }).then(function(data){
    var item = data.data && data.data[0];
    if(!item) throw new Error('返回结构缺少图片');
    if(item.b64_json) return 'data:image/jpeg;base64,' + item.b64_json;
    if(item.url) return item.url;
    throw new Error('返回中无图片数据');
  });
}

/** 入口：校验 → 确认（提示按张计费与还原局限）→ 生成 → 展示 */
function onGenerateLook(){
  var plan = styleState.plans[styleState.planIndex];
  if(!hasAnyItem(plan)){ toast('请先生成搭配', true); return; }
  var cfg = migrateAiConfig(state.settings.aiConfig);
  if(!cfg.imageBaseURL || !cfg.imageModel){
    toast('请先在设置中配置生图模型', true); return;
  }
  var prompt = buildImagePrompt(plan, styleState.req);
  confirmModal({
    title:'AI 生成上身效果图',
    message:'将根据当前方案的单品标签生成一张真人上身效果图。\n' +
      '注意：生成图为风格灵感，无法 1:1 还原真实单品；按张计费，仅成功出图才收费。\n' +
      '模型：' + cfg.imageModel + '，确认生成？',
    confirmText:'确认生成'
  }).then(function(ok){
    if(!ok) return;
    toast('效果图生成中，约需 10–30 秒…');
    callImageGeneration(cfg, prompt).then(function(src){
      showGeneratedLook(src);
    }).catch(function(e){
      toast('生图失败：' + (e.message || e), true);
    });
  });
}

/** 展示生成图并支持保存；data URL 直接下载，远程 url 打开后长按保存 */
function showGeneratedLook(src){
  var root = document.getElementById('modal-root');
  var mask = document.createElement('div');
  mask.className = 'picker-mask';
  mask.innerHTML =
    '<div class="picker" role="dialog" aria-modal="true">' +
      '<div class="picker-head"><span class="picker-title">AI 上身效果图</span>' +
        '<button type="button" class="picker-close" data-picker-close>' +
          icon('close') + '</button></div>' +
      '<img src="' + src + '" alt="AI 上身效果图" ' +
        'style="width:100%;border-radius:10px;display:block">' +
      '<div class="note-box" style="margin-top:10px">生成图为风格灵感参考，无法 1:1 还原真实单品。</div>' +
      '<button type="button" class="btn btn-primary btn-block" style="margin-top:12px" id="look-save">' +
        icon('download') + '保存图片</button>' +
    '</div>';
  mask.addEventListener('click', function(e){
    if(e.target === mask || e.target.closest('[data-picker-close]')) mask.remove();
  });
  root.appendChild(mask);
  document.getElementById('look-save').addEventListener('click', function(){
    if(src.indexOf('data:') === 0){
      downloadBlob('AI上身效果图_' + styleState.req.date + '.jpg', base64ToBlob(src));
      toast('图片已保存');
    }else{
      window.open(src, '_blank'); // 远程链接：新窗口打开，长按图片保存
    }
  });
}

/* ===== 模块 19：统计聚合与退役建议（纯逻辑 + 统计视图） ===== */

/** 解析记录日期，兼容 YYYY-MM-DD 与 YYYY/MM/DD */
function parseLogDate(s){
  if(!s) return null;
  var parts = String(s).replace(/\//g, '-').split('-');
  if(parts.length !== 3) return null;
  return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
}

/** 两个 Date 的整天差（b − a），与模块 8 接收字符串的 daysBetween 区分 */
function dayDiff(a, b){
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

/** 取近 N 天（含今天，0 ≤ 差 < N）的记录 */
function logsWithinDays(logs, days, today){
  return logs.filter(function(l){
    var d = parseLogDate(l.date);
    if(!d) return false;
    var diff = dayDiff(d, today);
    return diff >= 0 && diff < days;
  });
}

/** 统计每件服装的穿着次数：wornItems 包含该 id 的记录条数 */
function countWears(logs){
  var map = {};
  logs.forEach(function(l){
    (l.wornItems || []).forEach(function(id){
      map[id] = (map[id] || 0) + 1;
    });
  });
  return map;
}

/** 单品穿着次数排行（降序，同次按名称），取前 limit 条 */
function wearRanking(items, logs, limit){
  var counts = countWears(logs);
  return items.map(function(it){
    return {id:it.id, name:it.name, count:counts[it.id] || 0};
  }).sort(function(a, b){
    if(b.count !== a.count) return b.count - a.count;
    return a.id < b.id ? -1 : 1; // 同次数按 id 稳定排序，不依赖 locale
  }).slice(0, limit);
}

/** 近 30 天未穿的在橱单品（仅信息展示，不改变状态） */
function idleItems(items, logs, today){
  var counts = countWears(logsWithinDays(logs, 30, today));
  return items.filter(function(it){
    return it.status === '在橱' && !(counts[it.id] > 0);
  });
}

/**
 * 通用分布统计：按给定标签计数，空值归入「未标注」
 * @param {Array} values 原始值列表
 * @param {Array} labels 固定标签顺序
 */
function distribution(values, labels){
  var counts = {};
  labels.forEach(function(x){ counts[x] = 0; });
  values.forEach(function(v){
    var key = (v === null || v === undefined || v === '') ? '未标注' : v;
    if(!(key in counts)) counts[key] = 0;
    counts[key]++;
  });
  return counts;
}

/** 频次汇总：各窗口的穿着次数、穿着天数（date 去重）、未穿天数 */
function frequencySummary(logs, windows, today){
  return windows.map(function(days){
    var sub = logsWithinDays(logs, days, today);
    var daySet = {};
    sub.forEach(function(l){ daySet[l.date] = 1; });
    var wearDays = Object.keys(daySet).length;
    return {
      days:days,
      wearCount:sub.length,
      wearDays:wearDays,
      idleDays:Math.max(days - wearDays, 0)
    };
  });
}

// 不可逆破损关键词（问题备注命中即列入建议，最终由用户确认）
var IRREPARABLE_KEYS = ['不可逆', '无法修复', '无法修补'];

/** 建议退役清单：待退役成色 或 问题备注标注不可逆破损 */
function retireSuggestions(items){
  return items.filter(function(it){
    if(it.status === '退役') return false;
    if(it.condition === '待退役') return true;
    var note = it.problemNote || '';
    return IRREPARABLE_KEYS.some(function(k){ return note.indexOf(k) >= 0; });
  }).map(function(it){
    var reasons = [];
    if(it.condition === '待退役') reasons.push('成色标记为「待退役」');
    var note = it.problemNote || '';
    var hit = IRREPARABLE_KEYS.find(function(k){ return note.indexOf(k) >= 0; });
    if(hit) reasons.push('问题备注标注「' + note + '」');
    return {id:it.id, name:it.name, reasons:reasons};
  });
}
