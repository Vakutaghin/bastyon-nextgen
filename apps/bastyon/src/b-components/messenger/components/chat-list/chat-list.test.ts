import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { expect, it } from 'vitest'
import { i18n, setI18nLocale } from '@/i18n'
import type { Dialog } from '@/features/messenger/types'
import { useMessengerUiStore } from '@/features/messenger/store/messenger-ui-store'
import ChatList from './chat-list.vue'

it('в приглашениях только ожидающие ответа, в том числе уже просмотренные', async () => {
  setI18nLocale('ru')
  const direct: Dialog = {
    id: '!direct:host',
    partner: { id: '@peer:host', name: 'Peer' },
    invite: { by: '@peer:host' },
    unreadCount: 0,
  }
  const group = { ...direct, id: '!group:host', group: { memberCount: 3, previewIds: [] } }
  const joined = { ...direct, id: '!joined:host', invite: undefined, unreadCount: 1 }
  const pinia = createPinia()
  useMessengerUiStore(pinia).dialogsLoadedOnce = true
  const wrapper = mount(ChatList, {
    props: { dialogs: [direct, group, joined] },
    global: {
      plugins: [pinia, i18n],
      provide: { theme: {} },
      stubs: { ChatListItem: { props: ['dialog'], template: '<button>{{ dialog.id }}</button>' } },
    },
  })
  try {
    const chip = wrapper.get('[data-filter="invites"]')
    expect(chip.text()).toContain('2')
    await chip.trigger('click')
    const list = wrapper.get('[data-testid="chat-list-scroll"]')
    expect(list.text()).toContain(direct.id)
    expect(list.text()).toContain(group.id)
    expect(list.text()).not.toContain(joined.id)
    await list.get('button').trigger('click')
    expect(wrapper.emitted('select')).toEqual([[direct.id, true]])
    await wrapper.setProps({ dialogs: [joined] })
    expect(list.text()).toContain('Нет ожидающих приглашений')
    await wrapper.get('[data-filter="all"]').trigger('click')
    expect(list.text()).toContain(joined.id)
  } finally {
    wrapper.unmount()
  }
})
