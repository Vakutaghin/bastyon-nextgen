<template>
  <div class="stack">
    <p>{{ label('privacy') }}</p>
    <form class="row" @submit.prevent="connect">
      <input
        class="control grow"
        v-model="address"
        :placeholder="label('hub')"
        autocomplete="off"
      />
      <input class="control grow" v-model="nick" :placeholder="label('nick')" maxlength="32" />
      <input class="control grow" v-model="room" :placeholder="label('room')" />
      <input
        class="control grow"
        v-model="password"
        type="password"
        :placeholder="label('roomKey')"
        autocomplete="off"
      />
      <label><input type="checkbox" v-model="auto" />{{ label('auto') }}</label>
      <button class="primary" :disabled="!target || busy">{{ label('connect') }}</button>
    </form>
    <p class="error" v-if="failure">{{ failure }}</p>
    <div class="panel stack" v-for="h in rrc.hubs" :key="h.hash">
      <div class="row">
        <strong>{{ h.online ? label('online') : label('offline') }}</strong>
        <code class="grow">{{ h.hash }}</code>
        <button
          @click="
            () => {
              address = h.hash
              nick = h.nick
              auto = h.auto
              room = ''
            }
          "
        >
          {{ label('select') }}
        </button>
        <button v-if="h.online || h.auto" @click="rrc.disconnect(h)">
          {{ label('disconnect') }}
        </button>
        <button @click="rrc.disconnect(h, true)">{{ label('remove') }}</button>
      </div>
      <p v-if="h.error" class="error">{{ errorText(h.error) }}</p>
      <template v-if="h.online">
        <div class="row">
          <input class="control grow" v-model="command" placeholder="/list, /who, /topic, /nick" />
          <button
            :disabled="!command.startsWith('/')"
            @click="attempt(rrc.send(h, 20, '', command))"
          >
            {{ label('send') }}
          </button>
        </div>
        <small v-for="(n, i) in h.notices" :key="i">{{ n }}</small>
        <div v-for="r in h.known" :key="r" class="row">
          <div class="grow">
            <strong>{{ h.mentions.includes(r) ? '@ ' : '' }}#{{ r }}</strong> {{ h.topics[r] }}
            <small>{{ h.members[r] }}</small>
          </div>
          <template v-if="h.joined.includes(r)">
            <button class="primary" @click="openRoom(h.hash, r)">{{ label('open') }}</button>
            <button @click="attempt(rrc.leave(h, r))">{{ label('leave') }}</button>
          </template>
          <button v-else @click="attempt(rrc.join(h, r))">{{ label('join') }}</button>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRrcStore, rrcAddress } from '@/mesh/store/rrc-store'
import { useReticulumStore } from '@/mesh/store/reticulum-store'
import { useMeshChatStore } from '@/mesh/store/mesh-chat-store'
import { useMessengerStore } from '@/features/messenger/store'
import { useMeshErrorText } from '@/features/mesh/use-mesh-page'
import { meshErrorCode } from '@/mesh/store/radio-common'
const props = defineProps<{ link: string }>()
const { t } = useI18n()
const label = (k: string) => t('mesh.rns.nomad.' + k)
const rrc = useRrcStore()
const rns = useReticulumStore()
const messenger = useMessengerStore()
const address = ref('')
const nick = ref(rns.config.displayName)
const auto = ref(false)
const room = ref('')
const command = ref('/list')
const password = ref('')
const failure = ref('')
const busy = ref(false)
const errorText = useMeshErrorText()
const target = computed(() => rrcAddress(address.value))
watch(
  () => props.link,
  (v) => {
    address.value = v
    room.value = rrcAddress(v)?.room ?? ''
    password.value = ''
    auto.value = false
  },
  { immediate: true }
)
async function attempt(promise: Promise<unknown>) {
  failure.value = ''
  busy.value = true
  try {
    await promise
  } catch (e) {
    failure.value = errorText(meshErrorCode(e))
  } finally {
    busy.value = false
  }
}
function connect() {
  if (!target.value || !window.confirm(label('privacy') + '\n' + target.value.hub)) return
  void attempt(
    rrc.connect(
      target.value.hub,
      nick.value,
      auto.value,
      room.value || target.value.room,
      password.value
    )
  )
  password.value = ''
}
async function openRoom(hash: string, name: string) {
  const hub = rrc.hubs.find((h) => h.hash === hash)
  if (!hub || !rns.identityHash) return
  hub.mentions = hub.mentions.filter((n) => n !== name)
  const id = await useMeshChatStore().ensureRrcDialog(rns.identityHash, rrc.channel(hash, name))
  await messenger.openMessenger()
  await messenger.openChat(id)
}
</script>
