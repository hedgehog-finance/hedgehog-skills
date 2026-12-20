// Public GET operations aligned with Hedgehog shared/hithink.ts (5662d9602).
// [operation, title, parameters, official docs/api page]. '?' marks optional fields.
const routes = [
  ['meta.tickers.list', '标的列表获取', 'asset_type? limit?:int offset?:int', 'meta/tickers-list.md'],
  ['meta.tickers.search', '标的检索', 'q exchange? asset_type? limit?:int', 'meta/tickers-search.md'],
  ['a-share.ipo.calendar-list', '新股发行与申购', 'market status', 'a-share/ipo-calendar-list.md'],
  ['a-share.prices.snapshot', '行情快照', 'thscodes? limit?:int offset?:int', 'a-share/prices.md#prices-snapshot'],
  ['a-share.prices.historical', '历史 K 线', 'thscode interval start:int end:int adjust?', 'a-share/prices.md#prices-historical'],
  ['a-share.prices.historical-batch', '批量历史 K 线', 'thscodes interval start:int end:int adjust?', 'a-share/prices.md#prices-historical-batch'],
  ['a-share.financials.indicators', '财务指标数据', 'thscode report', 'a-share/financials-indicators.md'],
  ['a-share.financials.income-statements', '利润表', 'thscode period limit?:int start?:int end?:int', 'a-share/financials.md#financials-income-statements'],
  ['a-share.financials.balance-sheets', '资产负债表', 'thscode period limit?:int start?:int end?:int', 'a-share/financials.md#financials-balance-sheets'],
  ['a-share.financials.cash-flow-statements', '现金流量表', 'thscode period limit?:int start?:int end?:int', 'a-share/financials.md#financials-cash-flow-statements'],
  ['a-share.financials.income-statements-batch', '批量利润表', 'thscodes period limit?:int start?:int end?:int', 'a-share/financials.md#financials-income-statements-batch'],
  ['a-share.financials.balance-sheets-batch', '批量资产负债表', 'thscodes period limit?:int start?:int end?:int', 'a-share/financials.md#financials-balance-sheets-batch'],
  ['a-share.financials.cash-flow-statements-batch', '批量现金流量表', 'thscodes period limit?:int start?:int end?:int', 'a-share/financials.md#financials-cash-flow-statements-batch'],
  ['a-share.special-data.dragon-tiger-list', '龙虎榜数据', 'board_type? date?', 'a-share/special-data-dragon-tiger-list.md'],
  ['a-share.special-data.limit-up-statistics', '涨停强度与晋级统计', 'date?', 'a-share/special-data-limit-up-statistics.md'],
  ['a-share.special-data.dragon-tiger-stock-institution', '个股机构交易详情', 'thscode date? range_days?:int', 'a-share/special-data-dragon-tiger-stock-institution.md'],
  ['a-share.special-data.abnormal-monitor-list', '异动股票', 'state? page?:int size?:int', 'a-share/special-data-abnormal-monitor-list.md'],
  ['a-share.special-data.anomaly-analysis-list', '个股异动原因列表', 'tag_codes?', 'a-share/anomaly-analysis.md#special-data-anomaly-analysis-list'],
  ['a-share.special-data.anomaly-analysis-stock', '按股票查询个股异动原因', 'thscodes', 'a-share/anomaly-analysis.md#special-data-anomaly-analysis-stock'],
  ['a-share.auction.snapshot', 'A股集合竞价快照', 'thscodes stage?', 'a-share/auction.md#auction-snapshot'],
  ['a-share.auction.short-term-benchmark', '短线风向标竞价基准', 'date?', 'a-share/auction.md#auction-short-term-benchmark'],
  ['a-share.special-data.skyrocket-list', '飙升榜', 'period? limit?:int', 'a-share/hot-list-data.md#special-data-skyrocket-list'],
  ['a-share.special-data.hot-stock-list', 'A股热股榜单', 'period? limit?:int', 'a-share/hot-list-data.md#special-data-hot-stock-list'],
  ['a-share.special-data.hot-stock-list-history', '历史热股排行', 'date', 'a-share/hot-list-data.md#special-data-hot-stock-list-history'],
  ['a-share.special-data.hot-stock-rank-trend', '个股排名走势', 'thscode start_date end_date', 'a-share/hot-list-data.md#special-data-hot-stock-rank-trend'],
  ['a-share.special-data.limit-up-pool', '涨停股票池', 'date_ms?:int page?:int size?:int sort_field? sort_dir?', 'a-share/limit-up-data.md#special-data-limit-up-pool'],
  ['a-share.special-data.limit-down-pool', '跌停股票池', 'date_ms?:int page?:int size?:int sort_field? sort_dir?', 'a-share/limit-up-data.md#special-data-limit-down-pool'],
  ['a-share.special-data.limit-break-pool', '炸板股票池', 'date_ms?:int page?:int size?:int sort_field? sort_dir?', 'a-share/limit-up-data.md#special-data-limit-break-pool'],
  ['a-share.special-data.limit-up-ladder', '连板天梯', '', 'a-share/limit-up-data.md#special-data-limit-up-ladder'],
  ['a-share.special-data.dragon-tiger-department-classic-record', '营业部经典战绩', 'department_id', 'a-share/dragon-tiger-department.md#special-data-dragon-tiger-department-classic-record'],
  ['a-share.special-data.dragon-tiger-department-history', '营业部历史上榜记录', 'department_id page?:int size?:int min_net_buy_amount?:int sort_field? sort_dir?', 'a-share/dragon-tiger-department.md#special-data-dragon-tiger-department-history'],
  ['a-share.special-data.auction-stock-opportunities', '集合竞价个股机会筛选', 'date? warn_types? market? exclude_st?:bool thscodes? sort_by? sort_order? page?:int size?:int', 'a-share/auction-opportunities.md#special-data-auction-stock-opportunities'],
  ['a-share.special-data.auction-opportunity-dates', '集合竞价可选交易日期', '', 'a-share/auction-opportunities.md#special-data-auction-opportunity-dates'],
  ['a-share.valuations.snapshot', '估值数据', 'thscodes', 'a-share/valuations-snapshot.md'],
  ['a-share.corporate-actions.adjustment-factors', '除复权数据', 'thscode from? to?', 'a-share/corporate-actions-adjustment-factors.md'],
  ['hk-share.ipo.application-list', '港股新股递表记录', 'page?:int', 'hk-share/hk-share-ipo.md#ipo-application-list'],
  ['hk-share.ipo.calendar-list', '港股认购与待上市日历', 'status', 'hk-share/hk-share-ipo.md#ipo-calendar-list'],
  ['hk-share.ipo.issue-detail', '港股新股发行详情', 'issue_code', 'hk-share/hk-share-ipo.md#ipo-issue-detail'],
  ['a-share-index.catalog.ths-index-list', '同花顺指数列表', 'tag?', 'index/a-share-index.md#catalog-ths-index-list'],
  ['a-share-index.constituents.ths-stock-list', '同花顺指数成分股', 'thscode', 'index/a-share-index.md#constituents-ths-stock-list'],
  ['a-share-index.prices.snapshot', '指数行情快照', 'thscodes', 'index/a-share-index.md#prices-snapshot'],
  ['a-share-index.prices.historical', '指数历史 K 线', 'thscode interval start:int end:int', 'index/a-share-index.md#prices-historical'],
  ['a-share-index.prices.historical-batch', '指数批量历史 K 线', 'thscodes interval start:int end:int', 'index/a-share-index.md#prices-historical-batch'],
  ['fund.companies.detail', '基金公司详情', 'company_id', 'fund/companies-detail.md'],
  ['fund.profile.detail', '基金基本资料', 'thscode', 'fund/profile-detail.md'],
  ['fund.market.snapshot', '场内基金行情快照', 'thscode', 'fund/fund-market.md#market-snapshot'],
  ['fund.market.historical', '场内基金历史日线行情', 'thscode interval? start:int end:int', 'fund/fund-market.md#market-historical'],
  ['fund.market.historical-batch', '场内基金批量历史日线行情', 'thscodes interval? start:int end:int', 'fund/fund-market.md#market-historical-batch'],
  ['fund.financials.indicators', '基金财务指标', 'thscode', 'fund/fund-financials.md#financials-indicators'],
  ['fund.financials.income-statements', '基金利润表', 'thscode', 'fund/fund-financials.md#financials-income-statements'],
  ['fund.financials.balance-sheets', '基金资产负债表', 'thscode', 'fund/fund-financials.md#financials-balance-sheets'],
  ['fund.performance.nav', '基金净值', 'thscode range? nav_type?', 'fund/fund-performance.md#performance-nav'],
  ['fund.performance.nav-snapshot', '基金最新净值快照', 'thscodes', 'fund/fund-performance.md#performance-nav-snapshot'],
  ['fund.performance.returns', '基金区间收益', 'thscode? thscodes?', 'fund/fund-performance.md#performance-returns'],
  ['fund.performance.indicators-historical', '基金历史业绩指标', 'thscode start:int end:int', 'fund/fund-performance.md#performance-indicators-historical'],
  ['fund.performance.drawdowns', '基金最大回撤', 'thscode? thscodes?', 'fund/fund-performance.md#performance-drawdowns'],
  ['fund.portfolio.holdings', '基金重仓持仓', 'thscode', 'fund/portfolio-holdings.md'],
  ['fund.portfolio.stock-history', '基金历史股票持仓', 'thscode report_type end_date', 'fund/fund-portfolio.md#portfolio-stock-history'],
  ['fund.portfolio.bond-history', '基金历史债券持仓', 'thscode report_type end_date', 'fund/fund-portfolio.md#portfolio-bond-history'],
  ['fund.portfolio.stock-report-dates', '基金股票持仓报告日期', 'thscode report_type?', 'fund/fund-portfolio.md#portfolio-stock-report-dates'],
  ['fund.portfolio.bond-report-dates', '基金债券持仓报告日期', 'thscode report_type?', 'fund/fund-portfolio.md#portfolio-bond-report-dates'],
  ['fund.portfolio.asset-allocation', '基金资产配置', 'thscode', 'fund/fund-portfolio.md#portfolio-asset-allocation'],
  ['fund.portfolio.industry-allocation', '基金行业配置', 'thscode', 'fund/fund-portfolio.md#portfolio-industry-allocation'],
  ['fund.holders.detail', '基金持有人结构', 'thscode merge_scope?', 'fund/fund-holders.md#holders-detail'],
  ['fund.holders.top', '基金前十大持有人', 'thscode limit?:int', 'fund/fund-holders.md#holders-top'],
  ['fund.managers.investment-style', '投资风格', 'manager_id', 'fund/fund-managers.md#managers-investment-style'],
  ['fund.managers.performance', '基金经理业绩', 'manager_id range', 'fund/fund-managers.md#managers-performance'],
  ['fund.managers.experience', '从业经历', 'manager_id', 'fund/fund-managers.md#managers-experience'],
  ['fund.managers.detail', '基金经理详情', 'manager_id', 'fund/fund-managers.md#managers-detail'],
  ['fund.backtest.result', '基金在线回测', 'thscode buy_conditions sell_conditions buy_frequency_type max_buy_times:number per_buy_amount:number', 'fund/fund-backtest.md#backtest-result'],
  ['fund.backtest.indicators', '基金回测可用指标', '', 'fund/fund-backtest.md#backtest-indicators'],
  ['fund.quota.summary', 'QDII额度汇总', 'tab', 'fund/fund-quota.md#quota-summary'],
  ['fund.quota.list', 'QDII额度列表', 'tab buy?:bool', 'fund/fund-quota.md#quota-list'],
  ['fund.news.article-list', '基金资讯列表', 'thscode limit?:int offset?', 'fund/news-article-list.md'],
  ['fund.offerings.list', '基金募集列表', 'subscribe', 'fund/offerings-list.md'],
  ['fund.diagnostics.detail', '基金诊断详情', 'thscode', 'fund/diagnostics-detail.md'],
  ['fund.corporate-actions.dividends', '基金分红记录', 'thscode', 'fund/corporate-actions-dividends.md'],
  ['futures.varieties.list', '期货品种资料', '', 'futures/varieties-list.md'],
  ['futures.variety-plates.list', '期货品种板块', '', 'futures/variety-plates-list.md'],
  ['futures.contracts.detail', '期货合约详情', 'thscode', 'futures/futures-reference.md#contracts-detail'],
  ['futures.contracts.list', '期货合约基础信息列表', 'limit?:int offset?:int', 'futures/futures-reference.md#contracts-list'],
  ['futures.prices.intraday', '期货分时', 'thscode session? trade_date?', 'futures/futures-prices.md#prices-intraday'],
  ['futures.prices.daily', '期货K线', 'thscode start?:int end?:int time_period?', 'futures/futures-prices.md#prices-daily'],
  ['futures.positions.variety-daily', '期货品种日持仓', 'date', 'futures/futures-positions.md#positions-variety-daily'],
  ['futures.positions.company-variety-daily', '期货公司品种日持仓', 'date varieties', 'futures/futures-positions.md#positions-company-variety-daily'],
  ['futures.positions.contract-daily', '期货公司合约日持仓', 'thscode variety date', 'futures/futures-positions.md#positions-contract-daily'],
  ['futures.positions.contract-historical', '期货公司合约历史持仓', 'thscode variety company start_date', 'futures/futures-positions.md#positions-contract-historical'],
  ['futures.positions.company-list', '期货公司列表', '', 'futures/futures-positions.md#positions-company-list'],
  ['futures.basis.main-continuous-latest', '期货主连最新基差', '', 'futures/futures-basis.md#basis-main-continuous-latest'],
  ['futures.basis.historical', '期货历史基差', 'thscode spot_indicator_id?', 'futures/futures-basis.md#basis-historical'],
  ['futures.warehouse-receipts.historical', '期货历史仓单', 'thscode start_date end_date', 'futures/warehouse-receipts-historical.md'],
  ['futures.contracts.main-continuous-list', '期货主连资料', '', 'futures/futures-contracts-extended.md#contracts-main-continuous-list'],
  ['futures.contracts.main-list', '期货主力合约', '', 'futures/futures-contracts-extended.md#contracts-main-list'],
  ['futures.contracts.secondary-main-list', '期货次主力合约', '', 'futures/futures-contracts-extended.md#contracts-secondary-main-list'],
  ['futures.contracts.commodity-index-list', '商品指数合约列表', '', 'futures/futures-contracts-extended.md#contracts-commodity-index-list'],
  ['options.varieties.list', '期权品种资料', '', 'options/varieties-list.md'],
  ['options.contracts.detail', '期权合约详情', 'thscode', 'options/options-reference.md#contracts-detail'],
  ['options.contracts.list', '期权合约基础信息列表', 'limit?:int offset?:int', 'options/options-reference.md#contracts-list'],
  ['options.prices.intraday', '期权分时', 'thscode session? trade_date?', 'options/options-prices.md#prices-intraday'],
  ['options.prices.daily', '期权K线', 'thscode start?:int end?:int time_period?', 'options/options-prices.md#prices-daily'],
  ['news.article.detail', '资讯详情', 'client_type encoded_seq', 'news/article-detail.md'],
  ['news.topic.hot-list', '热门深度专题', 'cursor? limit?:int important_only?:bool', 'news/topic-hot-list.md'],
  ['news.anomaly.analysis', '日期范围异动解读', 'begin_date end_date thscode?', 'news/anomaly-analysis.md'],
  ['news.stock.timeline-list', '个股分时新闻', 'thscode offset size?:int', 'news/stock-timeline-list.md'],
  ['news.flash.list', '快讯列表', 'tag_id:int seq', 'news/news-flash.md#flash-list'],
  ['news.flash.refresh', '快讯刷新', 'tag_id:int seq create_time_ms:int', 'news/news-flash.md#flash-refresh'],
  ['news.notice.list', '个股公告列表', 'thscode ctime? limit?:int classify?', 'news/news-notice.md#notice-list'],
  ['news.notice.detail', '公告详情与解读', 'seq', 'news/news-notice.md#notice-detail'],
  ['a-share.calendar.trading-days', '交易日历', '', 'a-share/calendar-trading-days.md'],
  ['futures.calendar.trading-schedule', '期货交易日', 'thscode start_date end_date', 'futures/calendar-trading-schedule.md'],
  ['futures.calendar.session-timeline', '期货交易时间轴', 'thscode', 'futures/calendar-session-timeline.md'],
  ['options.calendar.session-timeline', '期权交易时间轴', 'thscode', 'options/calendar-session-timeline.md'],
  ['dump.market-dumps.daily-k.download-url', '全市场十年日线', '', 'market-dumps.md'],
  ['dump.market-dumps.daily-k-10d.download-url', '全市场近十日线', '', 'market-dumps.md'],
  ['dump.market-dumps.adjustment-factors.download-url', '全市场复权事件', '', 'market-dumps.md'],
];

// The offline description and the request validator use the same constraints.
function rules(id, name, type) {
  const choices = (...values) => ({ type, choices: values });
  switch (name) {
    case 'adjust': return choices('none', 'forward', 'backward');
    case 'interval': return id === 'a-share.prices.historical-batch' ? choices('1d', '1w', '1mo') : choices('1d');
    case 'period': return id.includes('.financials.') ? choices('annual', 'quarterly') : choices('day', 'hour');
    case 'stage': return choices('live', 'final');
    case 'state': return choices('current', 'history');
    case 'board_type': return choices('all', 'org', 'hot_money');
    case 'status': return id.startsWith('hk-share.') ? choices('subscribable', 'awaiting_listing')
      : choices('upcoming', 'subscribable', 'awaiting_listing');
    case 'market': return id.includes('.ipo.') ? choices('sh_sz', 'bj')
      : choices('a_share', 'sh_sz_main', 'sh_a', 'sz_a', 'gem', 'star');
    case 'subscribe': return choices('active', 'upcoming');
    case 'merge_scope': return choices('all', 'merged', 'separate');
    case 'nav_type': return choices('unit', 'adj', 'unit,adj');
    case 'range': return id.includes('.managers.') ? choices('month', 'tmonth', 'year', 'nowyear', 'now')
      : choices('week', 'month', 'tmonth', 'hyear', 'year', 'twoyear', 'tyear', 'fyear');
    case 'sort_dir': case 'sort_order': return choices('asc', 'desc');
    case 'session': return choices('pre_market', 'intraday', 'post_market');
    case 'time_period': return choices('day_1');
    case 'trade_date': return choices('0');
    case 'report': return { type: 'YYYY-Q', example: '2025-4' };
    case 'start': case 'end': case 'date_ms': return { type: 'ms', accepts: 'YYYY-MM-DD (Asia/Shanghai)' };
    case 'create_time_ms': return { type: 'ms', multipleOf: 1000 };
    case 'range_days': return choices(1, 3);
    case 'seq': return id.startsWith('news.flash.') ? { type, format: 'decimal digits' } : { type };
    case 'date': case 'from': case 'to': case 'begin_date': case 'start_date': case 'end_date':
      return { type: 'YYYY-MM-DD' };
    case 'thscode': case 'thscodes': {
      let maxCodes = name === 'thscode' ? 1 : 100;
      if (id.endsWith('-batch')) maxCodes = 10;
      else if (id === 'fund.market.snapshot') maxCodes = 100;
      else if (name === 'thscodes' && id.startsWith('fund.')) maxCodes = 20;
      else if (id.endsWith('anomaly-analysis-stock') || id.endsWith('auction-stock-opportunities')) maxCodes = 50;
      return { type, maxCodes };
    }
    case 'tab': return { type: 'array' };
    case 'buy_conditions': case 'sell_conditions': return { type: 'object or array' };
    case 'limit': {
      const max = {
        'meta.tickers.search': 50, 'meta.tickers.list': 10000, 'news.notice.list': 100, 'news.topic.hot-list': 10,
        'futures.contracts.list': 1000, 'options.contracts.list': 1000, 'fund.holders.top': 10,
        'a-share.special-data.skyrocket-list': 100, 'a-share.special-data.hot-stock-list': 100,
      }[id];
      return { type, min: 1, max: id.startsWith('a-share.financials.') ? 20 : max };
    }
    case 'page': return { type, min: 1 };
    case 'size': {
      const max = {
        'a-share.special-data.abnormal-monitor-list': 30, 'a-share.special-data.dragon-tiger-department-history': 30,
        'a-share.special-data.auction-stock-opportunities': 20, 'news.stock.timeline-list': 100,
        'a-share.special-data.limit-up-pool': 200, 'a-share.special-data.limit-down-pool': 200,
        'a-share.special-data.limit-break-pool': 200,
      }[id];
      return { type, min: 1, max };
    }
    default: return { type };
  }
}

export const catalog = new Map(routes.map(([id, title, fields, doc]) => [id, {
  id, title, path: '/api/' + id.replaceAll('.', '/'),
  docs: 'https://github.com/Hithink-Tech-Org/Financial-API/blob/main/docs/api/' + doc,
  params: Object.fromEntries(fields.split(' ').filter(Boolean).map(field => {
    const [key, type = 'string'] = field.split(':');
    const name = key.replace(/\?$/, '');
    return [name, { required: !key.endsWith('?'), ...rules(id, name, type) }];
  })),
}]));
