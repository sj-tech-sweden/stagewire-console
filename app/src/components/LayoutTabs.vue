<template>
  <nav class="layouts" aria-label="Screen layouts">
    <div class="layouts__list">
      <span v-for="l in layouts" :key="l.id" class="layouts__tab" :class="{ 'is-current': l.id === currentId }">
        <button type="button" :aria-pressed="l.id === currentId" :disabled="editing && l.id !== currentId" @click="currentId = l.id">{{ l.name }}</button>
        <button v-if="l.id === currentId && !editing" type="button" class="layouts__edit" :aria-label="`Change ${l.name}`" :title="`Change ${l.name}`" @click="edit"><q-icon name="edit" size="16px" /></button>
      </span>
    </div>
    <q-btn flat dense round icon="add" aria-label="New layout" title="New layout" :disable="editing">
      <q-menu>
        <q-list style="min-width: 200px">
          <q-item v-close-popup clickable @click="addLayout(true)"><q-item-section>Start from {{ layout.name }}</q-item-section></q-item>
          <q-item v-close-popup clickable @click="addLayout(false)"><q-item-section>Start with one window</q-item-section></q-item>
        </q-list>
      </q-menu>
    </q-btn>
  </nav>
</template>

<script setup>
import { ClosePopup as vClosePopup } from 'quasar';
import { addLayout, currentId, edit, editing, layout, layouts } from '../useLayouts.js';
</script>
