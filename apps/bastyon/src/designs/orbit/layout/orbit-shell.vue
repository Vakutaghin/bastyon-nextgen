<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  Hourglass,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRight,
  PanelsTopLeft,
  Search,
  UserRound,
} from '@lucide/vue'
import { useDesignSwitch } from '@/features/navigation/design-switch'
import { focusMainContent } from '@/helpers/a11y/skip-to-content'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import DownloadCenter from '../downloads/download-center.vue'
import OrbitNavigation from './orbit-navigation.vue'
import type { ShellState, Command } from './navigation'
import { useShell } from './use-shell'
import { useNavigation } from './use-navigation'
import { SC_Shell, SC_Columns, SC_Top, SC_Skip } from './styled'
import { SC_Shortcuts, SC_Badge } from './navigation.styled'
import { SC_Bar, SC_Brand, SC_Search, SC_Account } from './header.styled'

const props = defineProps<{ state: ShellState }>()
const emit = defineEmits<{ command: [id: Command] }>()
const { t } = useI18n()
const { design, label: designLabel } = useDesignSwitch()
const failedAvatar = ref<string>()
const {
  shell,
  drawer,
  mobile,
  slim,
  panel,
  setBar,
  docked,
  select,
  toggleRight,
  close,
  canBack,
  canForward,
  go,
  visible,
  hovered,
  onPointerEnter,
  goUp,
} = useShell((id) => emit('command', id))
const { groups, account, header, shortcuts, accessible } = useNavigation(
  () => props.state,
  () => mobile.value
)
</script>

<template>
  <SC_Shell :data-width="state.width" :data-mode="shell">
    <SC_Skip href="#app-content" @click.prevent="focusMainContent()">{{
      t('a11y.skipToContent')
    }}</SC_Skip>
    <SC_Bar :ref="setBar" data-screen-edge="top">
      <div>
        <OrbitButton
          v-if="drawer"
          variant="ghost"
          :icon-label="t('header.menu')"
          aria-haspopup="dialog"
          :aria-expanded="panel === 'navigation'"
          @click="panel = 'navigation'"
          ><Menu :size="23"
        /></OrbitButton>
        <SC_Brand type="button" aria-label="Bastyon" @click="select('feed')" />
        <div v-if="!mobile" class="history">
          <OrbitButton
            variant="ghost"
            :icon-label="t('header.back')"
            :disabled="!canBack"
            @click="go('back')"
            ><ArrowLeft :size="19"
          /></OrbitButton>
          <OrbitButton
            variant="ghost"
            :icon-label="t('header.forward')"
            :disabled="!canForward"
            @click="go('forward')"
            ><ArrowRight :size="19"
          /></OrbitButton>
        </div>
        <SC_Search
          v-if="!mobile"
          type="button"
          aria-keyshortcuts="/"
          aria-haspopup="dialog"
          :aria-label="t('search.title')"
          @click="select('search')"
          ><Search :size="20" /><span>{{ t('search.placeholder') }}</span
          ><kbd>/</kbd></SC_Search
        >
        <div class="tools" :data-scheduled="state.badges?.scheduled || undefined">
          <slot name="events" />
          <DownloadCenter v-if="state.account" />
          <OrbitButton
            v-for="item in header"
            :key="item.id"
            variant="ghost"
            :icon-label="accessible(item)"
            :title="item.label"
            :aria-haspopup="
              item.id === 'notifications' ||
              item.id === 'pending' ||
              item.id === 'scheduled' ||
              item.id === 'messenger'
                ? 'dialog'
                : undefined
            "
            :aria-pressed="
              item.id === 'pageWidth'
                ? state.width === 'full'
                : item.id === 'theme'
                  ? state.dark
                  : undefined
            "
            @click="select(item.id)"
          >
            <component :is="item.icon" :size="21" aria-hidden="true" />
            <SC_Badge v-if="item.badge" aria-hidden="true">{{
              item.badge > 99 ? '99+' : item.badge
            }}</SC_Badge>
          </OrbitButton>
          <OrbitButton
            v-if="design"
            variant="soft"
            :icon-label="mobile ? designLabel : undefined"
            :aria-label="designLabel"
            :title="designLabel"
            aria-haspopup="dialog"
            @click="design.request"
          >
            <PanelsTopLeft :size="19" aria-hidden="true" />
            <span v-if="!mobile">{{ design.target }}</span>
          </OrbitButton>
          <SC_Account
            type="button"
            :aria-label="t('settings.layout.menuTitle')"
            aria-haspopup="dialog"
            :aria-expanded="panel === 'account'"
            @click="panel = 'account'"
          >
            <img
              v-if="state.account?.avatar && state.account.avatar !== failedAvatar"
              :key="state.account.avatar"
              :src="state.account.avatar"
              alt=""
              referrerpolicy="no-referrer"
              @error="failedAvatar = ($event.target as HTMLImageElement).src"
            />
            <b v-else-if="state.account">{{ state.account.name.charAt(0).toUpperCase() }}</b>
            <b v-else><UserRound :size="19" /></b>
            <span
              >{{ state.account?.name || t('header.signIn')
              }}<small>{{ state.account?.balance }}</small></span
            >
            <Hourglass
              v-if="state.account?.registering"
              :aria-label="t('accountMsg.validationTitle')"
              :size="16"
            />
            <ChevronDown v-else :size="16" />
          </SC_Account>
        </div>
      </div>
    </SC_Bar>
    <SC_Columns
      :data-left="drawer ? 'off' : slim ? 'slim' : 'on'"
      :data-right="docked && !!$slots.right"
    >
      <aside v-if="!drawer" :aria-label="t('a11y.sidebarLeft')">
        <OrbitNavigation :groups="groups" :state="state" :slim="slim" @select="select" />
      </aside>
      <main id="app-content" tabindex="-1">
        <div class="tools">
          <h1>{{ state.title }}</h1>
          <slot name="title" />
          <div class="space" />
          <OrbitButton
            v-if="!drawer"
            :icon-label="t(slim ? 'postCard.expandMenu' : 'postCard.collapseMenu')"
            :aria-expanded="!slim"
            variant="ghost"
            @click="slim = !slim"
            ><PanelLeftOpen v-if="slim" :size="19" /><PanelLeftClose v-else :size="19"
          /></OrbitButton>
          <OrbitButton
            v-if="$slots.right"
            :icon-label="t(docked ? 'postCard.hideSidebar' : 'postCard.showSidebar')"
            :aria-expanded="docked || panel === 'recommendations'"
            variant="ghost"
            @click="toggleRight"
            ><PanelRight :size="19"
          /></OrbitButton>
          <slot name="actions" />
        </div>
        <slot :open-search="() => select('search')" />
        <SC_Top v-if="visible">
          <OrbitButton
            variant="soft"
            @click="goUp"
            @pointerenter="onPointerEnter"
            @pointerleave="hovered = false"
            ><ArrowUp :size="17" />{{ t('postCard.scrollToTop') }}</OrbitButton
          >
        </SC_Top>
      </main>
      <aside v-if="$slots.right && docked" :aria-label="t('a11y.sidebarRight')">
        <slot name="right" :close="close" />
      </aside>
    </SC_Columns>
    <SC_Shortcuts
      v-if="mobile"
      :aria-label="t('sidebar.navigation')"
      :data-screen-edge="shell === 'compact' ? 'bottom' : undefined"
    >
      <button
        v-for="item in shortcuts"
        :key="item.id"
        type="button"
        :aria-label="accessible(item)"
        :aria-current="item.id === state.active ? 'page' : undefined"
        @click="select(item.id)"
      >
        <component :is="item.icon" :size="21" aria-hidden="true" />
        <span>{{ item.label }}</span>
        <SC_Badge v-if="item.badge" aria-hidden="true">{{
          item.badge > 99 ? '99+' : item.badge
        }}</SC_Badge>
      </button>
    </SC_Shortcuts>
    <OrbitDialog
      :open="panel === 'navigation'"
      placement="left"
      :title="t('header.menu')"
      @update:open="close"
    >
      <div v-if="mobile">
        <OrbitButton
          variant="ghost"
          :icon-label="t('header.back')"
          :disabled="!canBack"
          @click="go('back')"
          ><ArrowLeft :size="19"
        /></OrbitButton>
        <OrbitButton
          variant="ghost"
          :icon-label="t('header.forward')"
          :disabled="!canForward"
          @click="go('forward')"
          ><ArrowRight :size="19"
        /></OrbitButton>
        <OrbitButton variant="ghost" @click="panel = 'account'">{{
          t('settings.layout.menuTitle')
        }}</OrbitButton>
      </div>
      <OrbitNavigation :groups="groups" :state="state" @select="select" />
    </OrbitDialog>
    <OrbitDialog
      :open="panel === 'account'"
      :title="state.account?.name || t('settings.layout.menuTitle')"
      @update:open="close"
    >
      <slot name="account" />
      <OrbitNavigation :groups="[account]" :state="state" @select="select" />
    </OrbitDialog>
    <OrbitDialog
      placement="top"
      :open="panel === 'search'"
      :title="t('search.title')"
      @update:open="close"
      ><slot name="search" :close="close"
    /></OrbitDialog>
    <OrbitDialog
      :open="panel === 'recommendations'"
      placement="right"
      :title="t('a11y.sidebarRight')"
      @update:open="close"
      ><slot name="right" :close="close"
    /></OrbitDialog>
  </SC_Shell>
</template>
