<script setup lang="ts">
import OrbitButton from '../controls/orbit-button.vue'
import { useQuestion } from './use-question'

import HelpLink from '../help/topic-link.vue'
import { useAppPermissionsTab } from '@/features/settings/use-app-permissions-tab'
const { t, permissionsStore, apps, permLabel, fmtDate, revoke, revokeAll, askRemove } =
  useAppPermissionsTab(useQuestion())
</script>

<template>
  <div>
    <h2>{{ t('settings.appPermissions.title') }} <HelpLink topic="mini-app-permissions" /></h2>
    <p>{{ t('settings.appPermissions.lead') }}</p>

    <p v-if="!permissionsStore.ready">
      {{ t('settings.appPermissions.loading') }}
    </p>

    <p v-else-if="apps.length === 0">
      {{ t('settings.appPermissions.empty') }}
    </p>

    <template v-else>
      <section
        class="card"
        v-for="app in apps"
        :key="app.appId"
        role="group"
        :aria-label="app.name"
      >
        <div class="bar">
          <span class="avatar">
            <img v-if="app.icon" :src="app.icon" :alt="app.name" />
            <span v-else>{{ app.name.charAt(0).toUpperCase() }}</span>
          </span>
          <strong>{{ app.name }}</strong>
          <OrbitButton variant="soft" type="button" @click="revokeAll(app.appId)">
            {{ t('settings.appPermissions.revokeAll') }}
          </OrbitButton>

          <OrbitButton variant="danger" v-if="app.canDelete" type="button" @click="askRemove(app)">
            {{ t('miniapps.deleteApp') }}
          </OrbitButton>
        </div>

        <div class="row" v-for="grant in app.grants" :key="grant.permission">
          <div class="info">
            <strong>{{ permLabel(grant.permission) }}</strong>

            <small>{{
              grant.state === 'denied'
                ? fmtDate(grant.grantedAt)
                : t('settings.appPermissions.grantedAt', { date: fmtDate(grant.grantedAt) })
            }}</small>
          </div>
          <small v-if="grant.state === 'denied'">
            {{ t('settings.appPermissions.denied') }}
          </small>
          <OrbitButton variant="soft" type="button" @click="revoke(app.appId, grant.permission)">
            {{ t('settings.appPermissions.revoke') }}
          </OrbitButton>
        </div>
      </section>
    </template>
  </div>
</template>
