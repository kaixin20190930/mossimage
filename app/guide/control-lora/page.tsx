import type { Metadata } from 'next';
import Link from 'next/link';
import { EditorialPage } from '@/components/editorial-page';
import { contentLastModified } from '@/lib/content-dates';
import { defaultOpenGraphImage } from '@/lib/social-metadata';
import { breadcrumbStructuredData, JsonLd } from '@/lib/structured-data';

const title = 'MOSS-Image Control LoRAs — Pose, Canny, Depth & 4 More';
const description = 'Choose all 7 MOSS-Image control LoRAs: files, ComfyUI folders, preprocessors, ai-toolkit edit format, settings, and fixes for ignored control maps.';
const canonical = 'https://mossimage.run/guide/control-lora/';
const controls = [
  { id: 'pose', name: 'MOSS-Image pose LoRA', use: 'Body, hand, and face placement', map: 'Colored skeleton on black', preprocessor: 'DWPose: body, hands, and face enabled' },
  { id: 'canny', name: 'MOSS-Image canny', use: 'Contours and framing', map: 'Thin white edges on black', preprocessor: 'Canny Edge: low 100, high 200' },
  { id: 'depth', name: 'MOSS-Image depth control', use: 'Near-to-far scene structure', map: 'Grayscale; near white, far black', preprocessor: 'Depth Anything V2' },
  { id: 'normal', name: 'Normal control', use: 'Surface direction and volume', map: 'Purple/cyan/green camera-space normals, not a height map', preprocessor: 'BAE Normal Map' },
  { id: 'lineart', name: 'Lineart control', use: 'Clean contours for recoloring or restyling', map: 'Sparse white lines on black', preprocessor: 'Realistic Lineart: coarse enabled' },
  { id: 'scribble', name: 'Scribble control', use: 'Loose composition sketches', map: 'Soft, thicker white strokes on black', preprocessor: 'HED Soft-Edge Lines: safe mode enabled' },
  { id: 'segmentation', name: 'MOSS-Image segmentation', use: 'Region boundaries and large shapes', map: 'Solid-color regions without large unlabeled black areas', preprocessor: 'UniFormer semantic segmentor' },
] as const;
const sections = [
  { id: 'maps', title: 'All 7 maps and downloads' },
  { id: 'map-details', title: 'Pose, canny, depth, segmentation' },
  { id: 'files', title: 'Files and folders' },
  { id: 'settings', title: 'Connect and configure' },
  { id: 'official-control', title: 'Official Color/Depth vs LoRA' },
  { id: 'fixes', title: 'Ignored maps and other fixes' },
] as const;

export const metadata: Metadata = { title, description, alternates: { canonical }, openGraph: { ...defaultOpenGraphImage, title, description, url: canonical, type: 'article' } };

export default function ControlLoraPage() {
  return <>
    <JsonLd data={{ '@context': 'https://schema.org', '@graph': [
      { '@type': 'TechArticle', headline: title, description, datePublished: '2026-11-22', dateModified: contentLastModified['guide/control-lora'], mainEntityOfPage: canonical, author: { '@type': 'Organization', name: 'Moxion Labs LLC' } },
      breadcrumbStructuredData([{ name: 'MOSS-Image Generator', url: 'https://mossimage.run/' }, { name: 'Guides', url: 'https://mossimage.run/guide/' }, { name: 'Control LoRAs', url: canonical }]),
    ] }}/>
    <EditorialPage
      breadcrumbs={[{ label: 'MOSS-Image Generator', href: '/' }, { label: 'Guides', href: '/guide/' }, { label: 'Control LoRAs' }]}
      eyebrow="COMMUNITY CONTROL ADAPTERS"
      title="MOSS-Image Control LoRAs: All 7 Maps, Files and Settings"
      intro="Use a pose, edge, depth, normal, lineart, scribble, or segmentation map to guide MOSS-Image-SFT. These community adapters use edit conditioning: the map is the reference image, while your prompt describes the finished scene."
      sections={sections}
      bottomLink={{ href: '/moss-image-edit/', label: 'Compare reference-image editing paths' }}
      publishedDate="November 22, 2026 · Updated November 24, 2026"
    >
      <section id="maps">
        <h2>All 7 MOSS-Image control LoRAs</h2>
        <p>Thedeoxen publishes these Apache-2.0 adapters for SFT. Choose one map type first. Each repository below includes its weight and matching ComfyUI JSON; follow that model card, not the Hub&apos;s generic auto-generated ControlNet code snippet.</p>
        <div className="comparison-table-wrap"><table><thead><tr><th>Control and purpose</th><th>Input map</th><th>Preprocessor</th><th>Repository and weight</th></tr></thead><tbody>
          {controls.map(control => <tr id={['pose', 'canny', 'depth', 'segmentation'].includes(control.id) ? `${control.id}-map` : control.id} key={control.id}>
            <th>{['pose', 'canny', 'depth', 'segmentation'].includes(control.id) ? <a href={`#${control.id}`}>{control.name}</a> : control.name}<br/><small>{control.use}</small></th>
            <td>{control.map}</td><td>{control.preprocessor}</td>
            <td><a href={`https://huggingface.co/thedeoxen/MOSS-Image-${control.id}-control-lora`} target="_blank" rel="noreferrer">thedeoxen/MOSS-Image-{control.id}-control-lora</a><br/><code>moss_image_sft_{control.id}_control_lora.safetensors</code></td>
          </tr>)}
        </tbody></table></div>
        <p>Install the preprocessors required by the downloaded workflow through <a href="https://github.com/Fannovel16/comfyui_controlnet_aux" target="_blank" rel="noreferrer">comfyui_controlnet_aux</a>. Preview the map before sampling. Segmentation colors label regions; they do not specify the final image&apos;s colors.</p>
      </section>

      <section id="map-details">
        <h2>Choose the control map for your task</h2>
        <h3 id="pose">MOSS Image pose LoRA</h3>
        <p>Use the MOSS Image pose LoRA when body position matters more than preserving the source photograph. Download <code>moss_image_sft_pose_control_lora.safetensors</code> into <code>ComfyUI/models/loras/</code> and import the author&apos;s pose workflow. This adapter targets SFT; compatibility with Base is not established here. Generate the reference with DWPose, enabling body, hands, and face, then inspect the colored skeleton on its black background.</p>
        <p>Fix missing joints or overlapping people in the map before rewriting the prompt. Describe clothing, character, lighting, and surroundings in text rather than asking the model to reproduce the skeleton itself. Keep both edit encoders on <code>ai-toolkit</code> and begin with the shared settings below.</p>
        <h3 id="canny">MOSS Image canny</h3>
        <p>Choose MOSS Image canny control to retain outlines and framing while changing materials or style. Save <code>moss_image_sft_canny_control_lora.safetensors</code> in <code>ComfyUI/models/loras/</code> and use the Canny-specific SFT workflow. The author&apos;s starting preprocessor thresholds are low 100 and high 200. Preview thin white contours on black; an unprocessed photograph is not the same input.</p>
        <p>A chair outline can guide shape while your prompt requests velvet, wood, or metal. If texture noise overwhelms the silhouette, inspect the edge map before changing inference settings. Use matching map/output aspect ratios and the shared edit recipe. Do not assume a standard text-to-image graph will consume the reference just because a LoRA node is present.</p>
        <h3 id="depth">MOSS Image depth control</h3>
        <p>MOSS Image depth control follows relative distance and scene layout rather than surface outlines alone. Put <code>moss_image_sft_depth_control_lora.safetensors</code> in <code>ComfyUI/models/loras/</code>, select SFT, and import the matching depth workflow. Prepare a grayscale reference with Depth Anything V2. Near objects should be lighter and distant areas darker; check polarity and obvious geometry errors in the preview.</p>
        <p>Use text to specify the subject, materials, and lighting that the depth map cannot describe. Keep the map aligned with the output canvas and connect it through the edit encoder. This community adapter is not the official Color/Depth concat adapter: the two paths have different graphs. Restore the documented graph before investigating an ignored reference.</p>
        <h3 id="segmentation">MOSS Image segmentation</h3>
        <p>Use MOSS Image segmentation for broad region boundaries and composition. Download <code>moss_image_sft_segmentation_control_lora.safetensors</code> to <code>ComfyUI/models/loras/</code> and load its SFT edit workflow. UniFormer semantic segmentation produces the flat-color map expected by the author&apos;s example. Inspect it for large unlabeled black areas, missing objects, and incorrect region boundaries before sampling.</p>
        <p>The region colors identify segments, not the colors you want in the final image. Explain what each part of the scene should become in your prompt, including its appearance and setting. Keep both edit branches on <code>ai-toolkit</code>. Start with one adapter and one map; this guide does not establish a multi-control stacking recipe or a guaranteed VRAM budget.</p>
      </section>

      <section id="files">
        <h2>ComfyUI files and folders</h2>
        <p>The authors&apos; example graph loads these native components. The two quoted download sizes were checked in the Comfy-Org file listing; they are not VRAM requirements.</p>
        <div className="comparison-table-wrap"><table><thead><tr><th>File</th><th>Folder under ComfyUI</th></tr></thead><tbody>
          <tr><th><code>moss_image_sft_int8_convrot.safetensors</code> (about 5.4 GB)</th><td><code>models/diffusion_models/</code></td></tr>
          <tr><th><code>qwen3.5_9b_w4a8_gptq.safetensors</code> (about 7.3 GB)</th><td><code>models/text_encoders/</code>; CLIP type <code>moss_image</code></td></tr>
          <tr><th><code>flux2-vae_small.safetensors</code></th><td><code>models/vae/</code></td></tr>
          <tr><th>The selected <code>moss_image_sft_*_control_lora.safetensors</code></th><td><code>models/loras/</code>; model LoRA loader</td></tr>
        </tbody></table></div>
        <p>Download the base components from <a href="https://huggingface.co/Comfy-Org/MOSS-Image/tree/main" target="_blank" rel="noreferrer">Comfy-Org/MOSS-Image</a>, then get one adapter and <code>moss_image_&lt;control&gt;_control.json</code> from its repository. Do not put these LoRA weights in <code>models/model_patches/</code>.</p>
        <p>Use current ComfyUI. The official native Image Edit and Color/Depth templates require 0.43.0 or later; text-to-image templates require 0.42.0 or later. An unknown edit node is a reason to check the build and startup log, not to substitute an unrelated text encoder. See the <Link href="/guide/local-deploy/">native installation guide</Link>.</p>
      </section>

      <section id="settings">
        <h2>Connect one control map and use the published settings</h2>
        <ol>
          <li>Import the selected adapter&apos;s complete workflow and select its SFT model, encoder, and VAE.</li>
          <li>Load the control LoRA on the diffusion model at strength <strong>1.0</strong>.</li>
          <li>Feed the preprocessed map as the single reference through <strong>Text Encode MOSS-Image Edit</strong>.</li>
          <li>Set <code>edit_format</code> to <strong><code>ai-toolkit</code> on both positive and negative encode nodes</strong>.</li>
          <li>Start with <strong>30 steps, CFG 4, Euler, and <code>simple</code></strong>. Describe the desired subject, materials, color, and setting; no trigger word is required.</li>
        </ol>
        <p>For a rigid result, the authors suggest reducing strength toward 0.7. Save a fixed-seed baseline before changing it. For example, a Canny map can retain a chair&apos;s outline while a prompt asks for a red velvet chair in a daylight studio.</p>
        <p>For an initial check, use a 1024 × 1024 output and matching map. Keep the same aspect ratio to avoid stretching; inspect any crop or resize. OpenMOSS recommends roughly 1–2 MP and positive width/height multiples of 16. These are starting guidelines, not a measured quality or memory guarantee.</p>
        <div className="callout"><strong>Do not combine unverified recipes.</strong><p>Start without a Turbo adapter and with only one control LoRA. The model cards do not establish a general two-control stacking recipe or compatibility with every few-step release. This is not evidence that all INT8/Turbo combinations are impossible; test the exact combination separately if you need it.</p></div>
      </section>

      <section id="official-control">
        <h2>Community control LoRA or official Color/Depth Control?</h2>
        <div className="comparison-table-wrap"><table><thead><tr><th>Path</th><th>Conditioning</th><th>Use the matching graph</th></tr></thead><tbody>
          <tr><th>Thedeoxen&apos;s 7 control LoRAs</th><td>One preprocessed map as an edit reference; <code>ai-toolkit</code> format</td><td>Adapter-specific edit workflow with its named preprocessor</td></tr>
          <tr><th>Official Color/Depth Control</th><td>A separate color/depth concat adapter and dedicated control nodes</td><td>Official template using MoGe geometry and its documented adapter connections</td></tr>
        </tbody></table></div>
        <p>The similar names do not make their files, nodes, or settings interchangeable. Start from the <a href="https://docs.comfy.org/tutorials/image/moss-image/moss-image" target="_blank" rel="noreferrer">official ComfyUI Color/Depth instructions</a> for that path. Neither local workflow adds image uploads to the mossimage.run hosted studio.</p>
      </section>

      <section id="fixes">
        <h2>Why is the control map ignored?</h2>
        <div className="comparison-table-wrap"><table><thead><tr><th>Observed result</th><th>Check first</th></tr></thead><tbody>
          <tr><th>Output ignores the map</th><td>Confirm the selected LoRA, nonzero strength, patched MODEL connection, reference-image connection, SFT checkpoint, and <code>ai-toolkit</code> on both encode branches.</td></tr>
          <tr><th>Output resembles the black-and-white map</th><td>Check that you used an edit-control workflow rather than ordinary image-to-image, and that the right LoRA loaded. This symptom alone does not prove a missing LoRA.</td></tr>
          <tr><th>Extra or missing limbs</th><td>Preview the DWPose skeleton for missing joints, overlapping people, and bad hand detections. Correct the map before adding more prompt instructions.</td></tr>
          <tr><th>Wrong structure or unexpected color</th><td>Check map type, orientation, aspect ratio, and polarity. Normal maps are not depth maps; segmentation IDs are not target colors.</td></tr>
          <tr><th>Missing nodes or out of memory</th><td>Read the startup/error log, update required nodes, and reduce canvas size or use supported offloading. Download sizes do not establish a 12 GB VRAM guarantee.</td></tr>
        </tbody></table></div>
        <p>Keep the model revision, adapter filename, map, prompt, seed, and full workflow with each result. For unrelated blur, guidance, or loader problems, use the <Link href="/troubleshooting/">MOSS-Image troubleshooting index</Link>.</p>
      </section>

      <section className="sources">
        <h2>Sources and verification boundary</h2>
        <p>Author model cards and official documentation checked November 22, 2026. The repository links in the map table are the source for each adapter. No GPU inference, VRAM benchmark, Turbo compatibility test, or control-LoRA training run was performed for this guide.</p>
        <a href="https://github.com/OpenMOSS/MOSS-Image/blob/main/USERGUIDE.md" target="_blank" rel="noreferrer">OpenMOSS resolution and inference guidance</a>
        <a href="https://docs.comfy.org/tutorials/image/moss-image/moss-image" target="_blank" rel="noreferrer">ComfyUI templates, versions, and official control workflow</a>
      </section>
    </EditorialPage>
  </>;
}
