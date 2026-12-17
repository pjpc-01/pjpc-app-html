/**
 * 咖啡馆 2026-12-16 一天限定（老板 12-16 下午：定格今天数据，暂停点餐/改付款/取消付款，只留详情）
 *  - 点单页：只显示「今天已经结束营业」，不能再下单
 *  - /api/cafe/orders：POST / PATCH / DELETE 全部 403 → 订单数据定格
 *  - 厨房屏（/cafe-kitchen、/my/cafe、老师端咖啡馆）：只能看单 + 详情 + 收据，不能改状态 / 收款 / 取消收款 / 删单
 * 要重新开：CAFE_FROZEN = false 再 build。
 */
export const CAFE_FROZEN = true
// 定格的是哪一天营业的数据（厨房屏「今日订单 / 今日已收 / 已完成」都按这天算，不会跟着日历翻页变空）
export const CAFE_FROZEN_DAY = "2026-12-16"
