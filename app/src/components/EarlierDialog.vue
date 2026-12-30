<template>
  <ec-dialog v-model="earlierOpen" title="Earlier shows" close-label="Close" size="sm">
    <div class="form">
      <p class="note">When you open or start another show, the one before it is kept here. The last 20 stay.</p>
      <ul class="park__list">
        <li v-for="show in earlierShows" :key="show.file">
          <div><b>{{ show.name }}</b><small>Until {{ show.at }}</small></div>
          <q-btn flat no-caps label="Open" :aria-label="`Open ${show.name}, until ${show.at}`" @click="openEarlier(show)" />
        </li>
      </ul>
    </div>
  </ec-dialog>
</template>

<script setup>
import EcDialog from '@sj-tech-sweden/ui/vue/EcDialog.vue';
import { earlierShows } from '../link.js';
import { earlierOpen, openEarlier } from '../useConsole.js';
</script>
