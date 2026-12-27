<template>
  <section class="command layout-bar" aria-label="Change this layout">
    <label class="layout-bar__name"><span>Layout name</span><input id="layout-name" v-model="layout.name" maxlength="24" autocomplete="off" @keydown.enter="done"></label>
    <button type="button" class="key" @click="copyLayout"><q-icon name="content_copy" size="18px" />Make a copy</button>
    <button type="button" class="key" :disabled="layouts.length < 2" @click="deleteLayout"><q-icon name="delete_outline" size="20px" />Delete</button>
    <button type="button" class="key" @click="restoreStandard">Restore standard</button>
    <p class="command__message">Drag the lines to resize. The lights keep running.</p>
    <button type="button" class="key" @click="cancel">Cancel</button>
    <q-btn color="primary" no-caps class="layout-bar__done" @click="done">Done</q-btn>
  </section>
</template>

<script setup>
import { cancel, copyLayout, deleteLayout, done, layout, layouts, restoreStandard } from '../useLayouts.js';
</script>
