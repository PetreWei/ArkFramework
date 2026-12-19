<script setup lang="ts">
import BattleModifiers from "./BattleModifiers.vue"
import {controls as c} from "../app/controls"
import {t} from "../i18n/i18n"
import {catalog,session} from "../app/stores"
import {capability} from "./stage/stageCatalog"
import {connectionNotice} from "./stage/rules"
</script>
<template>
  <div v-if="c" id="battle" :title="c.mode==='live'?'':c.state">
    <b v-if="c.mode==='live'&&c.online&&!session.live?.suspended">{{ c.state }}</b>
    <BattleModifiers v-if="catalog.current && !catalog.current.preview && !c.canEnd && c.mode!=='live' && (catalog.current.presetRoster?.length || capability(catalog.current,session.live)!=='unsupported')" :key="catalog.current.id" :stage="catalog.current.id"/>
    <button v-if="c.canRetry" id="retry" :disabled="c.sending" :title="t('重试','Retry')" @click="c.retry()">↻</button>
    <button v-if="c.canEnd" class="return" id="end" :disabled="c.sending" @click="c.send('end')">{{ t("结束并返回","End & return") }}</button>
    <span v-else-if="catalog.current && capability(catalog.current,session.live)==='unsupported'" class="previewLabel">{{ t("暂不支持","Unsupported") }}</span>
    <span v-else-if="catalog.current?.preview" class="previewLabel">{{ t("仅供预览","Preview only") }}</span>
    <template v-else-if="c.mode!=='live'">
      <small v-if="c.reason && c.reason!==connectionNotice(session.live)" role="status" tabindex="0" :title="c.reason" :aria-label="c.reason">ⓘ</small>
      <button id="launch" :title="c.reason || t('开始本地战斗','Start local battle')" class="primary" :disabled="!!c.reason||c.sending" @click="c.send('start')">{{ t("开始","Start") }}</button>
    </template>
  </div>
</template>
