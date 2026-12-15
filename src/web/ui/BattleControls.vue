<script setup lang="ts">
import {controls as c} from "./controls"
const t=(zh:string,en:string)=>c.value?.english?en:zh
</script>
<template>
  <div v-if="c" id="battle" :title="c.mode==='live'?'':c.state">
    <template v-if="c.mode==='team'">
      <button id="pull" :disabled="!c.online||c.sending" @click="c.pull">{{ t("读取原生编队","Pull native") }}</button>
      <button id="sync" :disabled="!!c.reason||c.sending" @click="c.send('sync')">{{ t("同步到原生","Sync to native") }}</button>
    </template>
    <b v-if="c.mode==='live'&&c.online">{{ c.state }}</b>
    <button v-if="c.canEnd" class="return" id="end" :disabled="c.sending" @click="c.send('end')">{{ t("结束并返回","End & return") }}</button>
    <template v-else-if="c.mode!=='live'">
      <small v-if="c.reason" role="status">{{ c.reason }}</small>
      <button id="launch" class="primary" :disabled="!!c.reason||c.sending" @click="c.send('start')">{{ t("开始本地战斗","Start local battle") }}</button>
    </template>
  </div>
</template>
