<template>
  <Modal
    :open="open"
    :width="480"
    :centered="true"
    :closable="!saving"
    :mask-closable="!saving"
    :title="t('editProfile.title')"
    @cancel="handleCancel"
  >
    <SC_ModalBody>
      <SC_Form>
        <SC_Field>
          <SC_Label>{{ t('editProfile.avatar') }}</SC_Label>
          <SC_AvatarRow>
            <SC_AvatarPreview v-if="avatarPreview" :src="avatarPreview" :alt="name" />
            <SC_AvatarPlaceholder v-else>{{ avatarInitial }}</SC_AvatarPlaceholder>

            <SC_AvatarActions>
              <SC_SmallBtn type="button" :disabled="saving" @click="fileInputRef?.click()">
                {{ t('editProfile.changeAvatar') }}
              </SC_SmallBtn>
              <SC_SmallBtn
                v-if="hasAvatar"
                type="button"
                class="danger"
                :disabled="saving"
                @click="removeAvatar"
              >
                {{ t('editProfile.removeAvatar') }}
              </SC_SmallBtn>
            </SC_AvatarActions>

            <input hidden ref="fileInputRef" type="file" accept="image/*" @change="onFileChange" />
          </SC_AvatarRow>
        </SC_Field>

        <SC_Field>
          <SC_Label for="edit-profile-name">{{ t('editProfile.name') }}</SC_Label>
          <SC_Input
            id="edit-profile-name"
            v-model="name"
            :maxlength="NAME_MAX"
            :placeholder="t('editProfile.namePlaceholder')"
            :disabled="saving"
          />
        </SC_Field>

        <SC_Field>
          <SC_Label for="edit-profile-about">{{ t('editProfile.about') }}</SC_Label>
          <Textarea
            id="edit-profile-about"
            v-model:value="about"
            :auto-size="{ minRows: 4, maxRows: 10 }"
            aria-describedby="edit-profile-budget"
            :status="remaining < 0 ? 'error' : undefined"
            :placeholder="t('editProfile.aboutPlaceholder')"
            :disabled="saving"
          />
          <SC_FieldError v-if="remaining < 0" id="edit-profile-budget">
            {{ t('editProfile.bytesOver', { bytes: -remaining }) }}
          </SC_FieldError>
          <SC_Hint v-else id="edit-profile-budget">
            {{
              t('editProfile.spaceLeft', {
                bytes: remaining,
                letters: remainingLetters,
              })
            }}
            <span v-if="pendingAvatar">{{ t('editProfile.avatarBudgetHint') }}</span>
          </SC_Hint>
        </SC_Field>

        <SC_Field>
          <SC_Label for="edit-profile-site">{{ t('editProfile.site') }}</SC_Label>
          <SC_Input
            id="edit-profile-site"
            v-model="site"
            :placeholder="t('editProfile.sitePlaceholder')"
            :disabled="saving"
          />
        </SC_Field>

        <SC_Field>
          <SC_Label for="edit-profile-language">{{ t('editProfile.language') }}</SC_Label>
          <Select
            id="edit-profile-language"
            v-model:value="language"
            :options="LANGUAGES"
            :disabled="saving"
          />
        </SC_Field>

        <SC_Field>
          <SC_Label for="edit-profile-address">{{ t('editProfile.donationAddresses') }}</SC_Label>
          <SC_Hint>{{ t('editProfile.donationAddressesHint') }}</SC_Hint>
          <SC_AddressList v-if="addresses.length">
            <SC_AddressRow
              v-for="(entry, index) in addresses"
              :key="entry.currency + entry.address"
            >
              <SC_AddressCurrency>{{ donationCurrencyLabel(entry.currency) }}</SC_AddressCurrency>
              <SC_AddressValue>{{ entry.address }}</SC_AddressValue>
              <SC_SmallBtn
                type="button"
                class="danger"
                :disabled="saving"
                :aria-label="t('editProfile.removeAddress')"
                :title="t('editProfile.removeAddress')"
                @click="removeAddress(index)"
              >
                <DeleteOutlined />
              </SC_SmallBtn>
            </SC_AddressRow>
          </SC_AddressList>
          <SC_AddressAdd>
            <Select
              v-model:value="newCurrency"
              :options="DONATION_CURRENCIES"
              :disabled="saving"
              :aria-label="t('editProfile.currency')"
            />
            <SC_Input
              id="edit-profile-address"
              v-model="newAddress"
              :placeholder="t('editProfile.addressPlaceholder')"
              :disabled="saving"
              autocomplete="off"
              spellcheck="false"
              @keydown.enter.prevent="addAddress"
            />
            <SC_SmallBtn type="button" :disabled="saving || !newAddress.trim()" @click="addAddress">
              {{ t('editProfile.addAddress') }}
            </SC_SmallBtn>
          </SC_AddressAdd>
          <SC_FieldError v-if="addressError" role="alert">{{ addressError }}</SC_FieldError>
        </SC_Field>
      </SC_Form>
    </SC_ModalBody>

    <template #footer>
      <SC_ModalActions>
        <Button type="default" :disabled="saving" @click="handleCancel">
          {{ t('editProfile.cancel') }}
        </Button>
        <Button type="primary" :loading="saving" :disabled="!canSave" @click="onSave">
          {{ saving && uploadingAvatar ? t('editProfile.uploadingAvatar') : t('editProfile.save') }}
        </Button>
      </SC_ModalActions>
    </template>
  </Modal>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { UserProfile } from '@/types/rpc-responses/user-get'
import { NICKNAME_MAX_LENGTH as NAME_MAX } from '@/helpers/profile/nickname-validation'
import { DONATION_CURRENCIES, donationCurrencyLabel } from '@/helpers/profile/donation-addresses'
import { useProfileEditor, LANGUAGES } from '@/features/profile/use-profile-editor'
import Button from '@/components/button'
import Textarea from '@/components/textarea'
import { DeleteOutlined } from '@/components/icons'
import Modal, { SC_ModalBody, SC_ModalActions } from '@/components/modal'
import Select from '@/components/select'
import {
  SC_Form,
  SC_Field,
  SC_Label,
  SC_Input,
  SC_AvatarRow,
  SC_AvatarPreview,
  SC_AvatarPlaceholder,
  SC_AvatarActions,
  SC_SmallBtn,
  SC_Hint,
  SC_FieldError,
  SC_AddressList,
  SC_AddressRow,
  SC_AddressCurrency,
  SC_AddressValue,
  SC_AddressAdd,
} from './styled'

const props = defineProps<{ open: boolean; profile?: UserProfile | null }>()
const emit = defineEmits<{
  (e: 'close'): void
  (e: 'updated', patch: Partial<UserProfile>): void
}>()

const { t } = useI18n()
const fileInputRef = ref<HTMLInputElement | null>(null)
const {
  name,
  about,
  site,
  language,
  hasAvatar,
  avatarPreview,
  avatarInitial,
  pendingAvatar,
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
