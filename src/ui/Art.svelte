<script lang="ts">
  import { artSvg } from '../lib/draw';
  let { svg }: { svg: string } = $props();
</script>
<img class="art" alt="" src="data:image/svg+xml,{encodeURIComponent(artSvg(svg, '#14222d', '#ffffff', 56))}" />
<style>img { background: #fff; border-radius: 3px; }</style>
