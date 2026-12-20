function wearCountRecent(wearLogs, clothingId, days, refDateStr){
  var ref = refDateStr || todayStr();
  return wearLogs.filter(function(log){
    if(log.wornItems.indexOf(clothingId) === -1) return false;
    var d = daysBetween(log.date, ref);
    return d >= 0 && d < days;
  }).length;
}

/** 取某单品最近一次穿着日期，无记录返回空串 */
function lastWornFor(wearLogs, clothingId){
  var dates = wearLogs
    .filter(function(log){ return log.wornItems.indexOf(clothingId) !== -1; })
    .map(function(log){ return log.date; });
  return dates.sort().pop() || '';
}

/**
 * 场合匹配分：需求为空 1 分；单品通用（occasions 为空）0.5 分；命中 1 分；不符 0 分
 */
function occasionScore(item, occasion){
  if(!occasion) return 1;
  var list = item.occasions || [];
  if(list.length === 0) return 0.5;
  return list.indexOf(occasion) !== -1 ? 1 : 0;
}

/**
 * 季节匹配分：规则同场合；「四季」单品视为全年命中
 */
function seasonScore(item, season){
  if(!season) return 1;
  var list = item.seasons || [];
  if(list.length === 0) return 0.5;
  if(list.indexOf('四季') !== -1) return 1;
  return list.indexOf(season) !== -1 ? 1 : 0;
}

/**
 * 颜色协调分（方案 5.4 简化规则）
 * @returns {number} 0.55–1
 */
function colorHarmony(colorNameA, colorNameB){
  if(!colorNameA || !colorNameB) return 0.75; // 未填颜色给中性偏上，不主导结果
  if(NEUTRAL_COLOR_NAMES.indexOf(colorNameA) !== -1 ||
     NEUTRAL_COLOR_NAMES.indexOf(colorNameB) !== -1) return 1;
  if(colorNameA === colorNameB) return 1;
  var ha = COLOR_HUE_MAP[colorNameA], hb = COLOR_HUE_MAP[colorNameB];
  if(ha == null || hb == null) return 0.8;
  var diff = Math.abs(ha - hb);
  diff = Math.min(diff, 360 - diff); // 取色环短弧
  if(diff <= 30) return 0.9;    // 同色系 / 邻近色
  if(diff >= 120) return 0.55;  // 强对比（如红配绿、橙配蓝）
  return 0.75;
}

/**
 * 硬条件过滤（方案 5.2）：在橱、非待退役、场合与季节不冲突
 * @returns {boolean}
 */
function isEligible(item, req){
  if(item.status !== '在橱') return false;
  if(item.condition === '待退役') return false;
  if(occasionScore(item, req.occasion) === 0) return false;
  if(seasonScore(item, req.season) === 0) return false;
  return true;
}

/** 把外部需求输入与设置合并为引擎内部规范结构 */
function normalizeReq(input, settings){
  input = input || {};
  return {
    date: input.date || todayStr(),
    occasion: input.occasion || '',
    season: input.season || '',
    styleNote: input.styleNote || '',
    avoidRepeatDays: settings ? Number(settings.avoidRepeatDays) || 0 : 0,
    balanceWeight: settings ? Number(settings.balanceWeight) : 0.30
  };
}

/** 预计算全部单品的近 30 天次数与最近穿着日期，避免打分时重复遍历 */
function buildContext(items, wearLogs, req){
  var ctx = {recentCounts:{}, lastWorn:{}};
  items.forEach(function(it){
    ctx.recentCounts[it.id] = wearCountRecent(wearLogs, it.id, 30, req.date);
    ctx.lastWorn[it.id] = lastWornFor(wearLogs, it.id);
  });
  return ctx;
}

/**
 * 单品五维打分（方案 5.3），权重归一化后输出 0–1
 * @param {Object} item 服装
 * @param {Object} req 规范化需求
 * @param {Object} ctx 预计算上下文
 * @param {number} colorScore 该单品相对基准色的颜色分
 * @returns {{total:number, raw:Object}}
 */
function scoreItem(item, req, ctx, colorScore){
  var raw = {
    occasion: occasionScore(item, req.occasion),
    season: seasonScore(item, req.season),
    balance: 1 - Math.min(ctx.recentCounts[item.id] / 5, 1),
    favorite: (Number(item.favorite) - 1) / 4,
    color: colorScore
  };
  var weights = {
    occasion:0.30, season:0.15,
    balance:req.balanceWeight, favorite:0.15, color:0.10
  };
  var wSum = 0, total = 0;
  Object.keys(weights).forEach(function(k){
    wSum += weights[k];
    total += weights[k] * raw[k];
  });
  total = total / wSum; // 归一：用户调整均衡权重后总分仍落在 0–1
  // 避免连续重复：最近穿着间隔小于阈值时降权（不硬排除，阈值 0 不生效）
  if(req.avoidRepeatDays > 0 && ctx.lastWorn[item.id]){
    var gap = daysBetween(ctx.lastWorn[item.id], req.date);
    if(gap >= 0 && gap < req.avoidRepeatDays) total *= 0.75;
  }
  return {total:roundTo(total, 3), raw:raw};
}

/**
 * 单槽位候选排序
 * @param {string} slot 槽位名
 * @param {Array} items 全部服装
 * @param {Object} req 规范化需求
 * @param {Object} ctx 上下文
 * @param {string} baseColor 颜色基准（内搭主色），空则用默认 0.75
 * @param {Array} [excludeIds] 需排除的服装 id（更换时使用）
 * @returns {Array<{item:Object, score:Object}>}
 */
function rankCandidates(slot, items, req, ctx, baseColor, excludeIds){
  var cats = SLOT_CATEGORIES[slot];
  return items
    .filter(function(it){
      if(cats.indexOf(it.category) === -1) return false;
      if(!isEligible(it, req)) return false;
      if(excludeIds && excludeIds.indexOf(it.id) !== -1) return false;
      return true;
    })
    .map(function(it){
      var cScore = baseColor ? colorHarmony(it.color, baseColor) : 0.75;
      return {item:it, score:scoreItem(it, req, ctx, cScore)};
    })
    .sort(function(a, b){ return b.score.total - a.score.total; });
}

/**
 * 生成 Top 3 整套方案（方案 5.3）
 * @returns {Array<Object>} 方案对象：slots（槽位→服装）、score、reasons、missing
 */
function generateOutfits(items, wearLogs, reqInput, settings){
  var req = normalizeReq(reqInput, settings);
  var ctx = buildContext(items, wearLogs, req);
  // 先排内搭，取其首选颜色作为整套颜色基准
  var ranked = {};
  ranked.top = rankCandidates('top', items, req, ctx, '');
  var baseColor = ranked.top[0] ? ranked.top[0].item.color : '';
  SLOT_ORDER.forEach(function(slot){
    if(slot === 'top') return;
    ranked[slot] = rankCandidates(slot, items, req, ctx, baseColor);
  });

  var plans = [];
  for(var k = 0; k < 3; k++){
    var slots = {}, slotScoreMap = {}, scoreTotals = [], missing = [];
    SLOT_ORDER.forEach(function(slot){
      var list = ranked[slot];
      if(list.length === 0){ missing.push(slot); return; }
      var picked = list[Math.min(k, list.length - 1)];
      slots[slot] = picked.item;
      slotScoreMap[slot] = picked.score; // 保留五维明细，供界面查看
      scoreTotals.push(picked.score.total);
    });
    var filledCount = SLOT_ORDER.length - missing.length;
    var avg = scoreTotals.length
      ? scoreTotals.reduce(function(a,b){ return a+b; }, 0) / scoreTotals.length : 0;
    var score = roundTo(avg + 0.05 * (filledCount / SLOT_ORDER.length), 3);
    plans.push({
      slots:slots,
      slotScores:slotScoreMap,
      score:score,
      reasons:buildOutfitReasons(slots, req, ctx, baseColor),
      missing:missing,
      source:'rule'
    });
  }
  return plans;
}
