<script setup lang="ts">
import AppLayout from '../components/layout/AppLayout.vue'
import { useTransfer } from '../composables/transfer'
import { useMarketI18n } from '../i18n'
import UiButton from '../ui/UiButton.vue'
const { t } = useMarketI18n()
const {
  session,
  text,
  preview,
  exporting,
  message,
  busy,
  reset,
  prepare,
  inspect,
  select,
  confirm,
  count,
} = useTransfer()
</script>
<template>
  <AppLayout>
    <section class="transfer container" data-testid="transfer">
      <h1>{{ t('transfer.title') }}</h1>
      <p>{{ t('transfer.intro') }}</p>
      <p>{{ t('transfer.private') }}</p>
      <UiButton v-if="!session.address" @click="session.ensureSignedIn()">{{
        t('transfer.access')
      }}</UiButton>
      <template v-else-if="preview">
        <strong>{{ preview.owner }} / {{ preview.network }}</strong>
        <p>
          {{
            t('transfer.counts', {
              favorites: preview.favorites.length,
              drafts: preview.drafts.length,
              deals: preview.deals.length,
            })
          }}
        </p>
        <UiButton
          v-if="count(preview) && !text"
          data-testid="transfer-confirm"
          :loading="busy"
          @click="confirm"
          >{{ t(exporting ? 'transfer.export' : 'transfer.import') }}</UiButton
        >
        <label v-if="exporting && text"
          >{{ t('transfer.copy') }}
          <textarea
            readonly
            :value="text"
            @focus="($event.target as HTMLTextAreaElement).select()"
          />
        </label>
        <UiButton variant="neutral" @click="reset">{{ t('ui.cancel') }}</UiButton>
      </template>
      <template v-else>
        <UiButton data-testid="transfer-prepare" @click="prepare">{{
          t('transfer.prepare')
        }}</UiButton>
        <label
          >{{ t('transfer.file')
          }}<input type="file" accept=".json,application/json" @change="select"
        /></label>
        <label
          >{{ t('transfer.paste')
          }}<textarea v-model="text" maxlength="1048576" spellcheck="false" autocapitalize="off" />
        </label>
        <UiButton :disabled="!text" @click="inspect()">{{ t('transfer.inspect') }}</UiButton>
      </template>
      <p v-if="message" role="status">{{ t(message) }}</p>
      <UiButton variant="ghost" :to="{ name: 'home' }">{{ t('transfer.home') }}</UiButton>
    </section>
  </AppLayout>
</template>
<style scoped>
.transfer {
  max-width: 640px;
  display: grid;
  gap: 16px;
  margin: 32px auto;
  overflow-wrap: anywhere;
  line-height: 1.5;
  grid-template-columns: minmax(0, 1fr);
}
.transfer label {
  display: grid;
  gap: 8px;
  min-width: 0;
}
.transfer textarea,
.transfer input {
  display: block;
  width: 100%;
  min-width: 0;
  color: inherit;
  background: var(--page);
  border: 1px solid var(--text2);
  border-radius: 12px;
  padding: 12px;
}
.transfer textarea {
  min-height: 96px;
}
</style>
