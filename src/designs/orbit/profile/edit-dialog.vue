<script setup lang="ts">
import { ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { Camera, ChevronDown, Globe, Trash2, Wallet } from '@lucide/vue'
import type { UserProfile } from '@/types/rpc-responses/user-get'
import { NICKNAME_MAX_LENGTH } from '@/helpers/profile/nickname-validation'
import { DONATION_CURRENCIES, donationCurrencyLabel } from '@/helpers/profile/donation-addresses'
import { useProfileEditor, LANGUAGES } from '@/features/profile/use-profile-editor'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitField from '../controls/orbit-field.vue'
import { SC_Editor } from './edit.styled'

const props = defineProps<{ open: boolean; profile: UserProfile }>()
const emit = defineEmits<{ close: []; updated: [patch: Partial<UserProfile>] }>()
const { t } = useI18n()
const id = useId()
const picker = ref<HTMLInputElement>()
const {
  name,
  about,
  site,
  language,
  avatarPreview,
  avatarInitial,
  picking,
  pendingAvatar,
  hasAvatar,
  onFileChange,
  removeAvatar,
  addresses,
  newCurrency,
  newAddress,
  addressError,
  addAddress,
  removeAddress,
  remaining,
  remainingLetters,
  canSave,
  saving,
  uploadingAvatar,
  handleCancel,
  onSave,
} = useProfileEditor(
  props,
  () => emit('close'),
  (patch) => emit('updated', patch)
)
</script>
<template>
  <OrbitDialog
    :open="open"
    :title="t('editProfile.title')"
    :persistent="saving"
    @update:open="handleCancel"
  >
    <SC_Editor>
      <div class="avatar">
        <div class="portrait">
          {{ avatarInitial
          }}<img
            v-if="avatarPreview"
            :src="avatarPreview"
            :key="avatarPreview"
            :alt="t('editProfile.avatar')"
            referrerpolicy="no-referrer"
            @error="($event.target as HTMLImageElement).hidden = true"
          />
        </div>
        <OrbitButton variant="soft" :disabled="saving" :busy="picking" @click="picker?.click()">
          <Camera :size="18" />{{ t('editProfile.changeAvatar') }}
        </OrbitButton>
        <OrbitButton
          v-if="hasAvatar"
          variant="ghost"
          :disabled="saving"
          :icon-label="t('editProfile.removeAvatar')"
          :title="t('editProfile.removeAvatar')"
          @click="removeAvatar"
        >
          <Trash2 :size="17" />
        </OrbitButton>
        <input
          ref="picker"
          type="file"
          hidden
          accept="image/*"
          :disabled="saving"
          @change="onFileChange"
        />
      </div>
      <OrbitField
        v-model="name"
        :label="t('editProfile.name')"
        :maxlength="NICKNAME_MAX_LENGTH"
        :placeholder="t('editProfile.namePlaceholder')"
        :disabled="saving"
        autocapitalize="none"
        spellcheck="false"
      />
      <div class="field">
        <label :for="id">{{ t('editProfile.about') }}</label>
        <textarea
          v-model="about"
          :id="id"
          :disabled="saving"
          rows="4"
          dir="auto"
          :placeholder="t('editProfile.aboutPlaceholder')"
          :aria-invalid="remaining < 0"
          :aria-describedby="id + '-budget'"
        />
        <small
          :id="id + '-budget'"
          :role="remaining < 0 ? 'alert' : undefined"
          data-testid="profile-budget"
        >
          <template v-if="remaining < 0">{{
            t('editProfile.bytesOver', { bytes: -remaining })
          }}</template>
          <template v-else
            >{{ t('editProfile.spaceLeft', { bytes: remaining, letters: remainingLetters }) }}
            <span v-if="pendingAvatar">{{ t('editProfile.avatarBudgetHint') }}</span></template
          >
        </small>
      </div>
      <OrbitField
        v-model="site"
        :label="t('editProfile.site')"
        inputmode="url"
        autocapitalize="none"
        spellcheck="false"
        :placeholder="t('editProfile.sitePlaceholder')"
        :disabled="saving"
      >
        <template #prefix><Globe :size="17" /></template>
      </OrbitField>
      <label class="field"
        >{{ t('editProfile.language') }}
        <select v-model="language" :disabled="saving">
          <option v-if="!LANGUAGES.some((item) => item.value === language)" :value="language">
            {{ language }}
          </option>
          <option v-for="item in LANGUAGES" :key="item.value" :value="item.value">
            {{ item.label }}
          </option>
        </select>
      </label>
      <details>
        <summary>
          <Wallet :size="18" />{{ t('editProfile.donationAddresses')
          }}<b v-if="addresses.length">{{ addresses.length }}</b
          ><ChevronDown :size="18" />
        </summary>
        <div class="wallets">
          <small>{{ t('editProfile.donationAddressesHint') }}</small>
          <ul v-if="addresses.length">
            <li v-for="(entry, index) in addresses" :key="entry.currency + entry.address">
              <div>
                <strong>{{ donationCurrencyLabel(entry.currency) }}</strong
                ><span dir="ltr">{{ entry.address }}</span>
              </div>
              <OrbitButton
                variant="ghost"
                :disabled="saving"
                :icon-label="t('editProfile.removeAddress')"
                :title="t('editProfile.removeAddress')"
                @click="removeAddress(index)"
                ><Trash2 :size="17"
              /></OrbitButton>
            </li>
          </ul>
          <label class="field"
            >{{ t('editProfile.currency') }}
            <select v-model="newCurrency" :disabled="saving">
              <option v-for="item in DONATION_CURRENCIES" :key="item.value" :value="item.value">
                {{ item.label }}
              </option>
            </select>
          </label>
          <OrbitField
            v-model="newAddress"
            :label="t('editProfile.addressPlaceholder')"
            :placeholder="t('editProfile.addressPlaceholder')"
            hide-label
            :disabled="saving"
            :error="addressError"
            autocomplete="off"
            autocapitalize="none"
            spellcheck="false"
            @keydown.enter.prevent="addAddress"
          />
          <OrbitButton
            variant="soft"
            :disabled="saving || !newAddress.trim()"
            @click="addAddress"
            >{{ t('editProfile.addAddress') }}</OrbitButton
          >
        </div>
      </details>
    </SC_Editor>
    <template #actions>
      <OrbitButton variant="ghost" :disabled="saving" @click="handleCancel">{{
        t('editProfile.cancel')
      }}</OrbitButton>
      <OrbitButton :busy="saving" :disabled="!canSave" @click="onSave">{{
        t(uploadingAvatar ? 'editProfile.uploadingAvatar' : 'editProfile.save')
      }}</OrbitButton>
    </template>
  </OrbitDialog>
</template>
