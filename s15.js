function callChatOnce(cfg, messages, useJsonFormat){
  var url = cfg.baseURL.replace(/\/+$/, '') + '/chat/completions';
  var headers = {'Content-Type':'application/json'};
  if(cfg.apiKey) headers['Authorization'] = 'Bearer ' + cfg.apiKey;
  var body = {
    model:cfg.model,
    messages:messages,
    temperature:0.4
  };
  if(useJsonFormat) body.response_format = {type:'json_object'};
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
    var msg = data.choices && data.choices[0] && data.choices[0].message;
    if(!msg || !msg.content) throw new Error('返回结构缺少 choices/message.content');
    return msg.content;
  });
}

/**
 * 统一 chat 调用：默认要求 JSON 输出；服务不支持 response_format 时自动去掉重试
 */
function callChat(cfg, messages){
  return callChatOnce(cfg, messages, true).catch(function(err){
    if(/response_format|json_object|400/.test(err.message)){
      return callChatOnce(cfg, messages, false);
    }
    throw err;
  });
}

/**
 * 生成本地预过滤后的衣橱候选快照（纯文本，每件一行 JSON）
 * 每槽位最多 6 件，控制输入 token；图片不参与，故不消耗图片算力
 * @returns {{text:string, counts:number}}
 */
function buildWardrobeSnapshot(items, req){
  var grouped = {};
  SLOT_ORDER.forEach(function(s){ grouped[s] = []; });
  items.forEach(function(it){
    if(!isEligible(it, req)) return;
    var slot = CATEGORY_SLOT[it.category];
    if(slot) grouped[slot].push(it);
  });
  var lines = [];
  SLOT_ORDER.forEach(function(slot){
    grouped[slot].slice(0, 6).forEach(function(it){
      lines.push(JSON.stringify({
        id:it.id, slot:slot, name:it.name,
        color:it.color || '', category:it.category, favorite:it.favorite,
        occasions:it.occasions || [], seasons:it.seasons || [],
        styleTags:it.styleTags || [], material:it.material || ''
      }));
    });
  });
  return {text:lines.join('\n'), counts:lines.length};
}

/** 构建推荐对话：系统角色约束输出格式，用户角色给需求与候选清单 */
function buildRecommendMessages(snapshotText, req){
  var system =
    '你是一名专业服装搭配师。根据用户需求与衣橱候选清单，从候选 id 中为每个槽位挑选 1 件组成完整搭配。\n' +
    '硬性要求：\n' +
    '1. 只能使用清单中出现过的 id，不得编造；不同槽位不能使用同一 id。\n' +
    '2. top、bottom 为必需槽位；配饰槽位有合适候选才填，没有就留空。\n' +
    '3. 综合考虑场合、季节、颜色协调（黑白灰百搭）、风格统一与穿着频次，避免总选同一件。\n' +
    '4. 只输出 JSON，结构：{"outfits":[{"slots":{"top":"id","bottom":"id","outer":"id","footwear":"id","bag":"id","scarf":"id","hat":"id"},"score":0.95,"confidence":0.9,"reasons":["理由1","理由2"]}]}\n' +
    '5. 输出 1 个你认为最优的方案；score、confidence 取 0–1 小数；reasons 给 2–3 条中文理由。';
  var user =
    '日期：' + req.date + '\n' +
    '场合：' + (req.occasion || '不限') + '\n' +
    '季节：' + (req.season || '不限') + '\n' +
    '风格备注：' + (req.styleNote || '无') + '\n' +
    '衣橱候选清单（每行一件 JSON）：\n' + snapshotText;
  return [{role:'system', content:system}, {role:'user', content:user}];
}

/**
 * 模型输出 JSON 容错解析：支持代码块包裹、前后多余文本
 * @returns {Object}
 */
function parseRecommendJson(text){
  if(typeof text !== 'string') throw new Error('模型返回不是文本');
  var s = text.trim();
  var fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if(fence) s = fence[1].trim();
  var first = s.indexOf('{'), last = s.lastIndexOf('}');
  if(first !== -1 && last > first) s = s.slice(first, last + 1);
  var data = JSON.parse(s);
  if(!data.outfits || !data.outfits.length) throw new Error('JSON 缺少 outfits');
  return data;
}

/**
 * 校验并归一模型返回的单套方案：id 映射回服装，丢弃编造/错槽位/重复 id
 */
function normalizeAiOutfit(raw, req, sourceName){
  var valid = {};
  state.items.forEach(function(it){ valid[it.id] = it; });
  var slots = {}, seen = {};
  SLOT_ORDER.forEach(function(slot){
    var id = raw.slots && raw.slots[slot];
    if(!id) return;
    var it = valid[id];
    if(!it) return;
    if(CATEGORY_SLOT[it.category] !== slot) return;
    if(seen[id]) return;
    seen[id] = true;
    slots[slot] = it;
  });
  var filled = SLOT_ORDER.filter(function(s){ return slots[s]; });
  var score = typeof raw.score === 'number'
    ? roundTo(raw.score, 3)
    : roundTo(0.7 + 0.05 * filled.length / SLOT_ORDER.length, 3);
  var reasons = Array.isArray(raw.reasons)
    ? raw.reasons.filter(function(r){ return typeof r === 'string'; }).slice(0, 3) : [];
  if(!reasons.length){
    reasons = buildOutfitReasons(slots, req,
      buildContext(state.items, state.logs, req),
      slots.top ? slots.top.color : '');
  }
  return {
    slots:slots, slotScores:{}, score:score, reasons:reasons,
    missing:SLOT_ORDER.filter(function(s){ return !slots[s]; }),
    source:sourceName === 'local-ai' ? 'local-ai' : 'cloud-ai'
  };
}

/** 判断两套方案槽位选择是否完全相同（用于去重补齐 Top3） */
function sameSlots(planA, planB){
  return SLOT_ORDER.every(function(s){
    var ia = planA.slots[s] ? planA.slots[s].id : null;
    var ib = planB.slots[s] ? planB.slots[s].id : null;
    return ia === ib;
  });
}

/**
 * AI 搭配主入口：成功返回 AI 方案 + 规则方案补齐的 3 套；
 * 任何失败（无候选/超时/解析失败）回退规则引擎并给出 fallback 说明
 * @returns {Promise<{plans:Array, source:string, fallback:string}>}
 */
function aiRecommend(reqInput){
  var cfg = migrateAiConfig(state.settings.aiConfig);
  var req = normalizeReq(reqInput, state.settings);
  var snapshot = buildWardrobeSnapshot(state.items, req);
  function fallbackPlan(msg){
    return {
      plans:generateOutfits(state.items, state.logs, reqInput, state.settings),
      source:'rule', fallback:msg
    };
  }
  if(snapshot.counts === 0){
    return Promise.resolve(fallbackPlan('衣橱中没有符合需求的候选，已回退规则引擎'));
  }
  var messages = buildRecommendMessages(snapshot.text, req);
  return callChat(cfg, messages).then(function(content){
    var data = parseRecommendJson(content);
    var aiPlan = normalizeAiOutfit(data.outfits[0], req, cfg.textProvider);
    // 规则方案补齐另外两套，保持界面 3 套可切换
    var extra = generateOutfits(state.items, state.logs, reqInput, state.settings)
      .filter(function(p){ return !sameSlots(p, aiPlan); })
      .slice(0, 2);
    return {plans:[aiPlan].concat(extra), source:aiPlan.source, fallback:''};
  }).catch(function(err){
    return fallbackPlan('AI 调用失败已回退规则引擎：' + (err.message || err));
  });
}
