<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import {
  Box,
  Cloud,
  CloudCheck,
  Copy,
  Ellipsis,
  Globe,
  Link2,
  LockKeyhole,
  Play,
  Plus,
  Search,
  Send,
  Square,
  Download,
} from '@lucide/vue'
import { formatLongDate } from '@/helpers/common/date-formatter'
import { formatFileSize } from '@/helpers/common/format-file-size'
import { buildNameLink } from '@/helpers/ipfs/ipfs-viewer'
import OrbitShell from '../layout/orbit-shell.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitField from '../controls/orbit-field.vue'
import OrbitMenu from '../overlays/orbit-menu.vue'
import GlobalSearch from '../search/global-search.vue'
import FeedFilters from '../feed/feed-filters.vue'
import { useFeedPage } from '../feed/use-feed-page'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import { SC_Stream, SC_Notice } from '../feed/styled'
import { SC_Node, SC_List, SC_Tools } from './styled'
import { fileIcon, useFiles } from './use-files'
const PermanentLink = defineAsyncComponent(() => import('./permanent-link.vue'))
const IpfsBrowser = defineAsyncComponent(() => import('./ipfs-browser.vue'))
const { state, command, dialog } = useFeedPage(true)
const {
  t,
  ipfs,
  signedIn,
  model,
  search,
  browser,
  size,
  list,
  links,
  fileMenu,
  act,
  send,
  canShareToChat,
} = useFiles()
const {
  node,
  files,
  permanent,
  sharing,
  remoteConfigured,
  loading,
  loadFailed,
  naming,
  dialog: entry,
  publicFiles,
} = model
</script>
<template>
  <OrbitShell :state="state" @command="command">
    <template #search="{ close }"><GlobalSearch @close="close" /></template>
    <template #actions>
      <OrbitButton
        variant="soft"
        :icon-label="t('header.ipfsBrowserBtn')"
        :title="t('header.ipfsBrowserBtn')"
        @click="browser = true"
        ><Globe :size="20"
      /></OrbitButton>
    </template>
    <SC_Stream>
      <SC_Notice v-if="!ipfs.available"
        ><Box :size="40" />{{ t('myFiles.desktopOnly') }}
        <OrbitButton @click="browser = true">{{
          t('header.ipfsBrowserBtn')
        }}</OrbitButton></SC_Notice
      >
      <SC_Notice v-else-if="!signedIn"
        ><LockKeyhole :size="32" /><OrbitButton @click="command('signIn')">{{
          t('shelf.signInButton')
        }}</OrbitButton></SC_Notice
      >
      <template v-else>
        <SC_Node>
          <div class="summary">
            <div class="cube"><Box :size="30" /></div>
            <div class="status">
              <strong
                >IPFS <span v-if="files.length"> / {{ size }}</span></strong
              >
              <small role="status" :class="{ online: node === 'running' && !ipfs.torActive }">{{
                t(ipfs.torActive ? 'header.ipfsTorBlockedTitle' : 'myFiles.node.' + node)
              }}</small>
            </div>
            <OrbitButton
              v-if="node === 'running'"
              variant="soft"
              :icon-label="t('header.ipfsStopBtn')"
              :title="t('header.ipfsStopBtn')"
              :disabled="sharing"
              @click="ipfs.stop()"
              ><Square :size="16"
            /></OrbitButton>
            <OrbitButton
              v-else-if="node === 'stopped'"
              variant="soft"
              :disabled="ipfs.torActive"
              @click="model.startNode()"
              ><Play :size="16" />{{ t('myFiles.startNode') }}</OrbitButton
            >
            <OrbitButton
              v-else-if="node === 'missing' && !loading"
              variant="soft"
              :disabled="ipfs.torActive"
              @click="model.startNode()"
            >
              <Download :size="16" />{{ t('header.ipfsInstallBtn') }}
            </OrbitButton>
          </div>
          <p v-if="ipfs.status === 'failed'" role="alert">
            {{ t('header.ipfsStatusError', { message: ipfs.message || t('header.ipfsError') }) }}
          </p>
          <template v-if="ipfs.busy">
            <progress
              v-if="ipfs.install"
              :value="ipfs.install.fraction"
              max="1"
              :aria-label="t('header.ipfsInstallTitle')"
            />
            <OrbitButton
              v-if="ipfs.status === 'installing'"
              variant="soft"
              @click="ipfs.abortInstall()"
              >{{ t('header.ipfsAbortInstall') }}</OrbitButton
            >
          </template>
          <div class="actions">
            <OrbitButton
              :busy="sharing"
              :disabled="loading || ipfs.busy"
              @click="model.share('public')"
              ><Plus v-if="!sharing" :size="18" />{{ t('myFiles.share') }}</OrbitButton
            >
            <OrbitButton
              variant="soft"
              :disabled="loading || sharing || ipfs.busy"
              @click="model.share('private')"
              ><LockKeyhole :size="17" />{{ t('myFiles.sharePrivately') }}</OrbitButton
            >
          </div>
          <div class="remote">
            <component :is="remoteConfigured ? CloudCheck : Cloud" :size="20" />
            <div>
              <p>{{ t(remoteConfigured ? 'myFiles.leadRemote' : 'myFiles.lead') }}</p>
              <button type="button" @click="model.openRemoteSettings()">
                {{ t(remoteConfigured ? 'myFiles.remoteSettings' : 'myFiles.remoteSetup') }}
              </button>
            </div>
          </div>
        </SC_Node>
        <OrbitSkeleton v-if="loading" />
        <SC_Notice v-else-if="loadFailed" role="alert"
          >{{ t('myFiles.loadFailed')
          }}<OrbitButton @click="model.load()">{{ t('shelf.retry') }}</OrbitButton></SC_Notice
        >
        <template v-else>
          <SC_Tools v-if="files.length || permanent.length">
            <OrbitField
              v-model="search"
              type="search"
              hide-label
              :label="t('shelf.search')"
              :placeholder="t('shelf.search')"
              ><template #prefix><Search :size="18" /></template
            ></OrbitField>
          </SC_Tools>
          <SC_Notice v-if="!list.length && !links.length && search.trim()"
            >{{ t('shelf.nothingFound')
            }}<OrbitButton variant="soft" @click="search = ''">{{
              t('mediaStudio.resetFilters')
            }}</OrbitButton></SC_Notice
          >
          <SC_List v-if="links.length">
            <h2>
              {{ t('myFiles.permanent.section') }} <span>{{ links.length }}</span>
            </h2>
            <ul>
              <li v-for="item in links" :key="item.name">
                <div class="icon violet"><Link2 :size="22" /></div>
                <div class="body">
                  <button type="button" :disabled="naming" @click="entry = item">
                    {{ model.targetOf(item) }}
                  </button>
                  <small :title="buildNameLink(item.name)"
                    >ipns://{{ item.name.slice(0, 10) }}...{{ item.name.slice(-6) }}</small
                  >
                  <small>{{
                    t('myFiles.permanent.updatedAt', { date: formatLongDate(item.updatedAt) })
                  }}</small>
                  <small v-if="!model.targetShared(item)" class="failed">{{
                    t('myFiles.permanent.notShared')
                  }}</small>
                </div>
                <div class="controls">
                  <OrbitButton
                    variant="ghost"
                    :title="t('myFiles.copyLink')"
                    :icon-label="t('myFiles.copyLink')"
                    @click="model.copyPermanent(item)"
                    ><Copy :size="18"
                  /></OrbitButton>
                  <OrbitButton
                    v-if="canShareToChat"
                    variant="ghost"
                    :title="t('shareToChat.action')"
                    :icon-label="t('shareToChat.action')"
                    @click="send(item)"
                    ><Send :size="18"
                  /></OrbitButton>
                  <OrbitButton
                    variant="soft"
                    :disabled="naming"
                    :title="t('myFiles.permanent.update')"
                    :icon-label="t('myFiles.permanent.update')"
                    @click="entry = item"
                    ><Link2 :size="19"
                  /></OrbitButton>
                </div>
              </li>
            </ul>
          </SC_List>
          <SC_Notice v-if="!files.length && !search.trim()">{{ t('myFiles.empty') }}</SC_Notice>
          <SC_List v-if="list.length">
            <h2>
              {{ t('myFiles.filesSection') }} <span>{{ list.length }}</span>
            </h2>
            <ul>
              <li v-for="file in list" :key="file.cid">
                <div class="icon" :class="{ violet: file.key }">
                  <component :is="fileIcon(file)" :size="22" />
                </div>
                <div class="body">
                  <strong>{{ file.name }}</strong>
                  <small
                    >{{ formatFileSize(file.size) }} /
                    {{ t(file.key ? 'myFiles.private' : 'myFiles.public')
                    }}<template v-if="file.received">
                      / {{ t('myFiles.received') }}</template
                    ></small
                  >
                  <small>{{ formatLongDate(file.addedAt) }}</small>
                  <small v-if="model.remoteStatus(file)" :class="model.remoteStatus(file)"
                    ><Cloud :size="14" />{{
                      t('myFiles.remote.' + model.remoteStatus(file))
                    }}</small
                  >
                </div>
                <div class="controls">
                  <OrbitButton
                    variant="soft"
                    :icon-label="t('myFiles.copyLink')"
                    :title="t('myFiles.copyLink')"
                    @click="model.copyLink(file)"
                    ><Copy :size="18"
                  /></OrbitButton>
                  <OrbitButton
                    v-if="canShareToChat"
                    variant="ghost"
                    :title="t('shareToChat.action')"
                    :icon-label="t('shareToChat.action')"
                    @click="send(file)"
                    ><Send :size="18"
                  /></OrbitButton>
                  <OrbitMenu
                    compact
                    :label="t('shelf.more')"
                    :items="fileMenu(file)"
                    @select="act(file, $event)"
                    ><Ellipsis :size="20"
                  /></OrbitMenu>
                </div>
              </li>
            </ul>
          </SC_List>
        </template>
      </template>
    </SC_Stream>
    <PermanentLink
      v-if="entry"
      :entry="entry"
      :files="publicFiles"
      :target="model.targetOf(entry)"
      :busy="naming"
      @close="entry = null"
      @copy="model.copyPermanent(entry)"
      @point="model.pointPermanent(entry, $event)"
    />
    <IpfsBrowser v-if="browser" @close="browser = false" />
    <FeedFilters v-if="dialog" :section="dialog" @close="dialog = undefined" />
  </OrbitShell>
</template>
