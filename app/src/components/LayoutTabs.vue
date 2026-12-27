<template>
  <nav class="layouts" aria-label="Screen layouts">
    <div class="layouts__list">
      <button v-for="l in layouts" :key="l.id" type="button" :aria-pressed="l.id === currentId" :disabled="editing && l.id !== currentId" @click="currentId = l.id">{{ l.name }}</button>
    </div>
    <q-btn flat dense round icon="dashboard_customize" aria-label="Change this layout" title="Change this layout" :disable="editing" @click="edit" />
  </nav>
</template>

<script setup>
import { currentId, edit, editing, layouts } from '../useLayouts.js';
</script>
