<template>
  <SC_Perms>
    <SC_PermsTitle
      >{{ t('settings.appPermissions.title') }} <HelpLink topic="mini-app-permissions"
    /></SC_PermsTitle>
    <SC_PermsLead>{{ t('settings.appPermissions.lead') }}</SC_PermsLead>

    <SC_PermsState v-if="!permissionsStore.ready">
      {{ t('settings.appPermissions.loading') }}
    </SC_PermsState>

    <SC_PermsState v-else-if="apps.length === 0">
      {{ t('settings.appPermissions.empty') }}
    </SC_PermsState>

    <template v-else>
      <SC_AppCard v-for="app in apps" :key="app.appId" role="group" :aria-label="app.name">
        <SC_AppHead>
          <SC_AppIcon>
            <img v-if="app.icon" :src="app.icon" :alt="app.name" />
            <span v-else>{{ app.name.charAt(0).toUpperCase() }}</span>
          </SC_AppIcon>
          <SC_AppName>{{ app.name }}</SC_AppName>
          <SC_RevokeAllBtn type="button" @click="revokeAll(app.appId)">
            {{ t('settings.appPermissions.revokeAll') }}
          </SC_RevokeAllBtn>
          <!-- S51: сайдлоад-приложение можно было установить, но не удалить. -->
          <SC_DeleteAppBtn v-if="app.canDelete" type="button" @click="askRemove(app)">
            {{ t('miniapps.deleteApp') }}
          </SC_DeleteAppBtn>
        </SC_AppHead>

        <SC_PermRow v-for="grant in app.grants" :key="grant.permission">
          <SC_PermInfo>
            <SC_PermName>{{ permLabel(grant.permission) }}</SC_PermName>
            <!-- У отказа дата решения без «выдано» — рядом и так метка «отказано». -->
            <SC_PermMeta>{{
              grant.state === 'denied'
                ? fmtDate(grant.grantedAt)
                : t('settings.appPermissions.grantedAt', { date: fmtDate(grant.grantedAt) })
            }}</SC_PermMeta>
          </SC_PermInfo>
          <SC_DeniedBadge v-if="grant.state === 'denied'">
            {{ t('settings.appPermissions.denied') }}
          </SC_DeniedBadge>
          <SC_RevokeBtn type="button" @click="revoke(app.appId, grant.permission)">
            {{ t('settings.appPermissions.revoke') }}
          </SC_RevokeBtn>
        </SC_PermRow>
      </SC_AppCard>
    </template>
  </SC_Perms>
</template>

<script setup lang="ts">
import Modal from '@/components/modal'
import {
  SC_Perms,
  SC_PermsTitle,
  SC_PermsLead,
  SC_PermsState,
  SC_AppCard,
  SC_AppHead,
  SC_AppIcon,
  SC_AppName,
  SC_PermRow,
  SC_PermInfo,
  SC_PermName,
  SC_PermMeta,
  SC_DeniedBadge,
  SC_RevokeBtn,
  SC_RevokeAllBtn,
  SC_DeleteAppBtn,
} from './app-permissions-tab.styled'
import HelpLink from '@/b-components/help/help-link.vue'
import { useAppPermissionsTab } from '@/features/settings/use-app-permissions-tab'
const { t, permissionsStore, apps, permLabel, fmtDate, revoke, revokeAll, askRemove } =
  useAppPermissionsTab((options) => Modal.confirm(options))
</script>
