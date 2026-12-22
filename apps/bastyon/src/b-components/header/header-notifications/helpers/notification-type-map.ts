export { notificationTypeLabelKey } from '@/features/notifications/notification-type-label'
/** Имя иконки из @/components/icons для каждого типа уведомления. */
export const ICON_BY_TYPE: Record<string, string> = {
  rating: 'StarFilled',
  like: 'StarFilled',
  comment: 'MessageOutlined',
  subscribe: 'UserAddOutlined',
  repost: 'RetweetOutlined',
  tip: 'DollarOutlined',
  mention: 'NotificationOutlined',
  other: 'EditOutlined',
}
