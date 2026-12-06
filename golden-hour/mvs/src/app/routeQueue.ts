/**
 * 特殊通行中的路线队列决策。
 *
 * 方向输入只取消“后续路线”，不会中断正在执行的翻窗、破拆、
 * 消防梯或楼梯动作；当前动作由各自的状态机继续完成。
 */
export function routeQueueAfterMovement<T>(
  queue: T[],
  input: { x: number; z: number } | null
): T[] {
  return input ? [] : queue;
}
