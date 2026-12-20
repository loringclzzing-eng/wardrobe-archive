/** 问题提示：需修补成色、问题备注、或穿后记录暴露的新问题 */
function problemSuggestions(items, logs){
  var out = [];
  items.forEach(function(it){
    if(it.status === '退役') return;
    var sources = [];
    if(it.condition === '需修补') sources.push('成色为「需修补」');
    if(it.problemNote) sources.push('问题备注：' + it.problemNote);
    logs.filter(function(l){
      return (l.wornItems || []).indexOf(it.id) >= 0 &&
             ((l.problems || '').length > 0 ||
              l.conditionAfter === '需修补' || l.conditionAfter === '待退役');
    }).forEach(function(l){
      if(l.problems) sources.push(l.date + ' 记录问题：' + l.problems);
      else if(l.conditionAfter) sources.push(l.date + ' 穿后成色：' + l.conditionAfter);
    });
    if(sources.length) out.push({id:it.id, name:it.name, sources:sources});
  });
  return out;
}

/* ---- 统计视图渲染 ---- */

/** 通用分布条形图：宽度按占总量百分比，0 值不显示 */
function barRowsHtml(counts, total){
  var entries = Object.keys(counts).map(function(k){ return [k, counts[k]]; })
    .filter(function(e){ return e[1] > 0; })
    .sort(function(a, b){ return b[1] - a[1]; });
  if(!entries.length) return '<div class="help-text">暂无数据</div>';
  return entries.map(function(e){
    var pct = total > 0 ? Math.round(e[1] / total * 100) : 0;
    return '<div class="bar-row">' +
      '<span class="bar-label">' + esc(e[0]) + '</span>' +
      '<span class="bar-track"><span class="bar-fill" style="width:' + pct + '%"></span></span>' +
      '<span class="bar-num">' + e[1] + ' · ' + pct + '%</span></div>';
  }).join('');
}

/** 次数排行条形图：宽度按相对最大值，整行可点进详情 */
function rankingRowsHtml(rank){
  var max = Math.max.apply(null, rank.map(function(r){ return r.count; }).concat([1]));
  return rank.map(function(r){
    var w = Math.round(r.count / max * 100);
    return '<a class="bar-row" href="#/item/' + r.id + '">' +
      '<span class="bar-label">' + esc(r.name) + '</span>' +
      '<span class="bar-track"><span class="bar-fill" style="width:' + w + '%"></span></span>' +
      '<span class="bar-num">' + r.count + ' 次</span></a>';
  }).join('');
}

/** 统计卡片外壳 */
function statCard(title, body){
  return '<div class="section-title">' + title + '</div>' +
    '<div class="card" style="padding:14px">' + body + '</div>';
}

/** 统计视图主渲染 */
function renderStats(){
  var app = document.getElementById('app');
  var items = state.items, logs = state.logs;
  if(!logs.length){
    // 空态：不显示 0% 图形（6.1 要求）
    app.innerHTML = '<div class="empty"><h3>还没有穿搭记录</h3>' +
      '<p>保存第一套搭配或补记一条穿搭后，这里会显示次数、场合、成色统计与退役建议。</p>' +
      '<a class="btn btn-primary" style="margin-top:14px" href="#/lognew">补记一条穿搭</a></div>';
    return;
  }

  var today = new Date();
  var html = ['<div class="page-head"><h2>统计与建议</h2>' +
    '<a class="btn btn-outline btn-sm" href="#/logs">返回记录</a></div>'];

  // 1) 频次汇总：近 30/90/365
  var freq = frequencySummary(logs, [30, 90, 365], today);
  html.push(statCard('频次汇总', '<div class="freq-grid">' + freq.map(function(f){
    return '<div class="freq-cell"><div class="freq-num">' + f.wearCount + '</div>' +
      '<div class="freq-tag">近 ' + f.days + ' 天穿着</div>' +
      '<div class="freq-sub">' + f.wearDays + ' 个穿着天 · ' +
      f.idleDays + ' 个未穿天</div></div>';
  }).join('') + '</div>'));

  // 2) 单品穿着次数排行 Top10
  html.push(statCard('单品穿着次数排行（Top 10）',
    rankingRowsHtml(wearRanking(items, logs, 10))));

  // 3) 近 30 天未穿清单（仅提示盘活）
  var idle = idleItems(items, logs, today);
  html.push(statCard('近 30 天未穿（在橱）', idle.length
    ? '<div class="idle-list">' + idle.map(function(it){
        return '<a class="chip" href="#/item/' + it.id + '">' + esc(it.name) + '</a>';
      }).join('') + '<div class="help-text" style="margin-top:10px">可考虑盘活，闲置不影响状态。</div></div>'
    : '<div class="help-text">近 30 天在橱单品均有穿着。</div>'));

  // 4) 场合分布（未记录场合归「未标注」）
  var occCounts = distribution(logs.map(function(l){ return l.occasion; }),
    OCCASIONS.slice());
  html.push(statCard('场合分布', barRowsHtml(occCounts, logs.length)));

  // 5) 喜爱度分布：服装 favorite 与记录 favoriteThatDay 分开
  var favItemCounts = distribution(items.map(function(it){ return it.favorite; }),
    [1, 2, 3, 4, 5]);
  var favLogCounts = distribution(logs.map(function(l){ return l.favoriteThatDay; }),
    [1, 2, 3, 4, 5]);
  html.push(statCard('喜爱度分布（服装档案）',
    barRowsHtml(renameKeys(favItemCounts, function(k){ return k + ' 星'; }), items.length)));
  html.push(statCard('当日感受分布（穿搭记录）',
    barRowsHtml(renameKeys(favLogCounts, function(k){ return k + ' 星'; }),
      logs.filter(function(l){ return l.favoriteThatDay; }).length)));

  // 6) 成色与状态分布
  var condCounts = distribution(items.map(function(it){ return it.condition; }),
    CONDITIONS.slice());
  var statusCounts = distribution(items.map(function(it){ return it.status; }),
    STATUSES.slice());
  html.push(statCard('成色分布', barRowsHtml(condCounts, items.length)));
  html.push(statCard('状态分布', barRowsHtml(statusCounts, items.length)));

  // 7) 退役建议
  var retire = retireSuggestions(items);
  html.push(statCard('退役与问题建议 · 建议退役（' + retire.length + '）', retire.length
    ? retire.map(function(r){
      return '<div class="advise-row"><div><b>' + esc(r.name) + '</b>' +
        '<div class="help-text">' + r.reasons.map(esc).join('；') + '</div></div>' +
        '<button type="button" class="btn btn-danger-outline btn-sm retire-btn" data-id="' +
          r.id + '">确认退役</button></div>';
    }).join('')
    : '<div class="help-text">暂无建议退役单品。</div>'));

  // 8) 问题提示
  var problems = problemSuggestions(items, logs);
  html.push(statCard('问题提示（' + problems.length + '）', problems.length
    ? problems.map(function(p){
      return '<div class="advise-row"><div><b>' + esc(p.name) + '</b>' +
        p.sources.map(function(s){
          return '<div class="help-text">' + esc(s) + '</div>';
        }).join('') + '</div>' +
        '<a class="btn btn-outline btn-sm" href="#/edit/' + p.id + '">查看</a></div>';
      }).join('')
    : '<div class="help-text">暂无问题提示。</div>'));

  app.innerHTML = html.join('');

  // 退役确认：事件委托
  app.querySelectorAll('.retire-btn').forEach(function(btn){
    btn.addEventListener('click', function(){
      confirmRetire(btn.getAttribute('data-id'));
    });
  });
}
