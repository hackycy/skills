---
name: "gpt-image-gen"
description: "Generate or edit raster images, create variants from references, or manage local GPT Image service profiles, API keys, endpoints and default models through the bundled CLI. Use for photos, illustrations, textures, sprites, mockups and cutouts. Prefer native tools for editing SVG, code or existing vector systems."
disable-model-invocation: true
---

# Image Generation Skill

Generates or edits images for the current project (for example website assets, game assets, UI mockups, product mockups, wireframes, logo design, photorealistic images, or infographics).

## CLI mode and rules

This skill has a single execution path: the bundled `scripts/image_gen.py` CLI. It exposes three image commands and a local settings command:

- `generate`: create a new image from a prompt (text only; accepts no input images)
- `edit`: edit one or more existing images, or generate with reference images (`--image`, repeatable)
- `generate-batch`: run many generation jobs from a JSONL file
- `config`: inspect the active service or open the local profile editor without generating images

Rules:
- Use the bundled `scripts/image_gen.py` CLI for all image generation and editing. Do not create one-off SDK runners.
- Live calls require an active local profile and network access. Skip configuration entirely for `--dry-run`.
- Never modify `scripts/image_gen.py`. If something is missing, ask the user before doing anything else.
- Never silently switch from `gpt-image-2` to `gpt-image-1.5`; ask the user first unless they explicitly requested `gpt-image-1.5`. For transparent output, follow the transparent workflow below.
- Use `generate` when there are no input images. Any request with input images (edit targets or reference images) goes through `edit --image`.
- Use `--n` for variants of one prompt; use `generate-batch` for many distinct prompts/assets.
- Always pass `--out` (or `--out-dir`) to a deliberate path. Reruns fail if the target file already exists unless `--force` is passed.

CLI output policy:
- Write final artifacts under `output/imagegen/`. Use `tmp/imagegen/` for intermediate files (for example JSONL batches) and delete them when done.
- Use `--out` or `--out-dir` to control output paths; keep filenames stable and descriptive.
- Do not overwrite an existing asset unless the user explicitly asked for replacement; otherwise create a sibling versioned filename such as `hero-v2.png` or `item-icon-edited.png`.
- Never leave a project-referenced asset only in `tmp/imagegen/` or at the default `output/imagegen/output.png` path.

Prompt guidance lives in `references/prompting.md` and `references/sample-prompts.md`.
CLI docs and scripts:
- `references/cli.md`
- `references/image-api.md`
- `scripts/image_gen.py`
- `scripts/remove_chroma_key.py`

## When to use
- Inspect or manage this skill's image service profiles, keys or default models
- Generate a new image (concept art, product shot, cover, website hero)
- Generate a new image using one or more reference images for style, composition, or mood
- Edit an existing image (inpainting, lighting or weather transformations, background replacement, object removal, compositing, transparent background)
- Produce many assets or variants for one task

## When not to use
- Extending or matching an existing SVG/vector icon set, logo system, or illustration library inside the repo
- Creating simple shapes, diagrams, wireframes, or icons that are better produced directly in SVG, HTML/CSS, or canvas
- Making a small project-local asset edit when the source file already exists in an editable native format
- Any task where the user clearly wants deterministic code-native output instead of a generated bitmap

## Service configuration

Use the installed skill's absolute script path when working outside its directory. See [configuration and troubleshooting](references/configuration.md) for details.

- Set up service profiles in the local editor. On first save, the editor creates a separate local master key if needed. Never read or share the key file, or confirm a rebuild on the user's behalf.
- For status questions, run `python scripts/image_gen.py config status --json` and report only the requested metadata. For explicit configuration changes, run `python scripts/image_gen.py config open` directly. Stop after management unless the user also requested images.
- When asked where the master key is stored, evaluate `runpy.run_path(script_path)["MASTER_KEY_PATH"]` with the same Python interpreter and OS account as the CLI. Use the absolute path to the installed skill's `scripts/config_store.py` as `script_path` and report only the resulting path.
- Before a live image task, run `config status --json`. On `ready`, use the active profile and its model unless the user specified a different model. Do not insert a default `--model` flag.
- On `unconfigured` or `no_active_profile`, ask whether to open the local settings page. If declined, stop. On approval, run `config open` in a persistent terminal session. Keep it running while the user fills in the form. If the browser did not open, share the printed local link privately with the user.
- After the user clicks **Finish** and the command exits successfully, recheck status. Resume the original request once if ready. Stop on cancellation, timeout or unresolved errors. Never ask for a key in chat or enter one for the user.
- For invalid configuration, missing dependencies or HTTP 401/403, follow the [repair steps](references/configuration.md). Never silently retry a paid job or switch accounts.

## Decision tree

Think about two separate questions:

1. **Intent:** is this a new image or an edit of an existing image?
2. **Execution strategy:** is this one asset or many assets/variants?

Intent:
- If the user wants to modify an existing image while preserving parts of it, treat the request as **edit**.
- If the user provides images only as references for style, composition, mood, or subject guidance, treat the request as **generate** intent, but run it through the `edit` subcommand because `generate` accepts no input images.
- If the user provides no images, treat the request as **generate** and use the `generate` subcommand.

CLI edit semantics:
- Pass each input image with a repeated `--image` flag; order is meaningful, so label each image by index and role in the prompt (`Image 1: edit target`, `Image 2: style reference`).
- Use `--mask` (a single PNG with an alpha channel, same size as the first input image) when the edit needs a mask. Masking is prompt-guided; do not promise exact pixel-perfect mask boundaries.
- `gpt-image-2` always uses high fidelity for image inputs. Use `--input-fidelity` only with `edit` and a model that accepts the flag.
- For edits, preserve invariants aggressively and save non-destructively by default.

Execution strategy:
- Single asset: `generate` or `edit` with `--out`.
- Many distinct assets: one JSONL line per distinct asset and run `generate-batch --input <jsonl> --out-dir <dir>`.
- Variants of one prompt: `--n` (1-10). Do not use `n` as a substitute for separate prompts; distinct assets need distinct prompts/jobs.

Assume the user wants a new image unless they clearly ask to change an existing one.

## Workflow
1. Follow Service configuration above for live requests. Use the effective model for all model-specific decisions.
2. Decide the intent: `generate` or `edit` (any input images -> `edit`).
3. Decide whether the output is preview-only or meant to be consumed by the current project.
4. Decide the execution strategy: single `generate`/`edit`, `--n` variants, or `generate-batch`.
5. Collect inputs up front: prompt(s), exact text (verbatim), constraints/avoid list, and any input images.
6. For every input image, label its role explicitly:
   - reference image
   - edit target
   - supporting insert/style/compositing input
7. If the user asked for a photo, illustration, sprite, product image, banner, or other explicitly raster-style asset, use the CLI rather than substituting SVG/HTML/CSS placeholders. If the request is for an icon, logo, or UI graphic that should match existing repo-native SVG/vector/code assets, prefer editing those directly instead.
8. Augment the prompt based on specificity:
   - If the user's prompt is already specific and detailed, normalize it into a clear spec without adding creative requirements.
   - If the user's prompt is generic, add tasteful augmentation only when it materially improves output quality.
9. Run the bundled CLI (`generate`, `edit`, or `generate-batch`) with an explicit `--out` or `--out-dir`. Use `--dry-run` to preview the payload and output paths without calling the API.
10. For transparent-output requests, follow the transparent workflow below.
11. Inspect outputs and validate: subject, style, composition, text accuracy, and invariants/avoid items.
12. Iterate with a single targeted change, then re-check.
13. For preview-only work, show the image inline; the file can remain where `--out` wrote it.
14. For project-bound work, write the final artifact under `output/imagegen/` (or the user's requested path) and update any consuming code or references. Never leave a project-referenced asset only at the default `output/imagegen/output.png` path.
15. For batches or multi-asset requests, persist every requested deliverable final in the workspace unless the user explicitly asked to keep outputs preview-only. Discarded variants do not need to be kept unless requested.
16. Always report the final saved path(s) for any workspace-bound asset(s), plus the final prompt or prompt set and that the bundled CLI was used.

## Transparent image requests

If the selected model supports native transparency, use `--background transparent --output-format png` with that model. For `gpt-image-2`, which lacks native transparency, use this workflow:

1. Generate with `gpt-image-2` on a flat, uniform chroma-key background that contrasts with the subject (for example a solid green or magenta backdrop), and state the background color explicitly in the prompt. Keep the subject away from the key color.
2. Run `python scripts/remove_chroma_key.py --input <generated.png> --out output/imagegen/<cutout>.png --key-color "#00ff00"` (or `--auto-key corners` / `--auto-key border`) to convert the key color to alpha. Output must be `.png` or `.webp`.
3. Inspect the result for halos, key-color spill, or eaten edges; retry with `--soft-matte`, `--edge-feather`, `--edge-contract`, or `--spill-cleanup` as needed.

If the user needs native/true transparency, the subject is too complex for clean chroma-key removal, or local background removal fails validation: explain the tradeoff and ask before switching to `gpt-image-1.5` with `--background transparent --output-format png`. Switch without asking only if the user explicitly requested `gpt-image-1.5`.

## Prompt augmentation

Reformat user prompts into a structured, production-oriented spec. Make the user's goal clearer and more actionable, but do not blindly add detail.

Treat this as prompt-shaping guidance, not a closed schema. Use only the lines that help, and add a short extra labeled line when it materially improves clarity.

### Specificity policy

Use the user's prompt specificity to decide how much augmentation is appropriate:

- If the prompt is already specific and detailed, preserve that specificity and only normalize/structure it.
- If the prompt is generic, you may add tasteful augmentation when it will materially improve the result.

Allowed augmentations:
- composition or framing hints
- polish level or intended-use hints
- practical layout guidance
- reasonable scene concreteness that supports the stated request

Not allowed augmentations:
- extra characters or objects that are not implied by the request
- brand names, slogans, palettes, or narrative beats that are not implied
- arbitrary side-specific placement unless the surrounding layout supports it

## Use-case taxonomy (exact slugs)

Classify each request into one of these buckets and keep the slug consistent across prompts and references.

Generate:
- photorealistic-natural — candid/editorial lifestyle scenes with real texture and natural lighting.
- product-mockup — product/packaging shots, catalog imagery, merch concepts.
- ui-mockup — app/web interface mockups and wireframes; specify the desired fidelity.
- infographic-diagram — diagrams/infographics with structured layout and text.
- scientific-educational — classroom explainers, scientific diagrams, and learning visuals with required labels and accuracy constraints.
- ads-marketing — campaign concepts and ad creatives with audience, brand position, scene, and exact tagline/copy.
- productivity-visual — slide, chart, workflow, and data-heavy business visuals.
- logo-brand — logo/mark exploration, vector-friendly.
- illustration-story — comics, children’s book art, narrative scenes.
- stylized-concept — style-driven concept art, 3D/stylized renders.
- historical-scene — period-accurate/world-knowledge scenes.

Edit:
- text-localization — translate/replace in-image text, preserve layout.
- identity-preserve — try-on, person-in-scene; lock face/body/pose.
- precise-object-edit — remove/replace a specific element (including interior swaps).
- lighting-weather — time-of-day/season/atmosphere changes only.
- background-extraction — transparent background / clean cutout. Follow the transparent workflow above.
- style-transfer — apply reference style while changing subject/scene.
- compositing — multi-image insert/merge with matched lighting/perspective.
- sketch-to-render — drawing/line art to photoreal render.

## Shared prompt schema

Use the following labeled spec as prompt scaffolding:

```text
Use case: <taxonomy slug>
Asset type: <where the asset will be used>
Primary request: <user's main prompt>
Input images: <Image 1: role; Image 2: role> (optional)
Scene/backdrop: <environment>
Subject: <main subject>
Style/medium: <photo/illustration/3D/etc>
Composition/framing: <wide/close/top-down; placement>
Lighting/mood: <lighting + mood>
Color palette: <palette notes>
Materials/textures: <surface details>
Text (verbatim): "<exact text>"
Constraints: <must keep/must avoid>
Avoid: <negative constraints>
```

Notes:
- `Asset type` and `Input images` are prompt scaffolding, not dedicated CLI flags.
- `Scene/backdrop` refers to the visual setting. It is not the same as the CLI `--background` parameter, which controls output transparency behavior.
- Execution controls such as `Quality:`, `Input fidelity:`, masks, output format, and output paths are CLI flags (`--quality`, `--input-fidelity`, `--mask`, `--output-format`, `--out`/`--out-dir`), not prompt fields.

Augmentation rules:
- Keep it short.
- Add only the details needed to improve the prompt materially.
- For edits, explicitly list invariants (`change only X; keep Y unchanged`).
- If any critical detail is missing and blocks success, ask a question; otherwise proceed.

## Examples

### Generation example (hero image)
```text
Use case: product-mockup
Asset type: landing page hero
Primary request: a minimal hero image of a ceramic coffee mug
Style/medium: clean product photography
Composition/framing: wide composition with usable negative space for page copy if needed
Lighting/mood: soft studio lighting
Constraints: no logos, no text, no watermark
```

### Edit example (invariants)
```text
Use case: precise-object-edit
Asset type: product photo background replacement
Primary request: replace only the background with a warm sunset gradient
Constraints: change only the background; keep the product and its edges unchanged; no text; no watermark
```

## Prompting best practices
- Structure prompt as scene/backdrop -> subject -> details -> constraints.
- Include intended use (ad, UI mock, infographic) to set the mode and polish level.
- Use camera/composition language for photorealism.
- Only use SVG/vector stand-ins when the user explicitly asked for vector output or a non-image placeholder.
- Quote exact text and specify typography + placement.
- For tricky words, spell them letter-by-letter and require verbatim rendering.
- For multi-image inputs, reference images by index and describe how they should be used.
- For edits, repeat invariants every iteration to reduce drift.
- Iterate with single-change follow-ups.
- If the prompt is generic, add only the extra detail that will materially help.
- If the prompt is already detailed, normalize it instead of expanding it.
- See `references/cli.md` and `references/image-api.md` for model, `quality`, `input_fidelity`, masks, output format, and output-path guidance.
- For transparent images, follow the transparent workflow above.

More principles: `references/prompting.md`.
Copy/paste specs: `references/sample-prompts.md`.

## Guidance by asset type
Asset-type templates (website assets, game assets, wireframes, logo) are consolidated in `references/sample-prompts.md`.

## gpt-image-2 guidance

New profiles start with `gpt-image-2`. Apply these rules when it is the effective model.

- CLI `gpt-image-2` does not support `background=transparent`; ask before using `gpt-image-1.5` unless the user explicitly requested that model.
- `gpt-image-2` always uses high fidelity for image inputs; do not set `input_fidelity` with this model.
- `gpt-image-2` supports `quality` values `low`, `medium`, `high`, and `auto`.
- Use `quality low` for fast drafts, thumbnails, and quick iterations. Use `medium`, `high`, or `auto` for final assets, dense text, diagrams, identity-sensitive edits, or high-resolution outputs.
- Square images are typically fastest to generate. Use `1024x1024` for fast square drafts.
- If the user asks for 4K-style output, use `3840x2160` for landscape or `2160x3840` for portrait.
- `gpt-image-2` size may be `auto` or `WIDTHxHEIGHT` if all constraints hold: max edge `<= 3840px`, both edges multiples of `16px`, long-to-short ratio `<= 3:1`, total pixels between `655,360` and `8,294,400`.

Popular `gpt-image-2` sizes:
- `1024x1024` square
- `1536x1024` landscape
- `1024x1536` portrait
- `2048x2048` 2K square
- `2048x1152` 2K landscape
- `3840x2160` 4K landscape
- `2160x3840` 4K portrait
- `auto`

## CLI conventions

### Temp and output conventions
- Use `tmp/imagegen/` for intermediate files (for example JSONL batches); delete them when done.
- Write final artifacts under `output/imagegen/`.
- Use `--out` or `--out-dir` to control output paths; keep filenames stable and descriptive.

### Dependencies
Prefer `uv` for dependency management in this repo.

For live requests install both packages. Local profile management only needs `cryptography`.
```bash
uv pip install openai cryptography
```

Optional for image inspection and downscaling:
```bash
uv pip install pillow
```

Portability note:
- If you are using the installed skill outside this repo, install dependencies into that environment with its package manager.
- In uv-managed environments, `uv pip install ...` remains the preferred path.

If installation is not possible in this environment, tell the user which dependency is missing and how to install it into their active environment.

### Script-mode notes
- CLI commands + examples: `references/cli.md`
- API parameter quick reference: `references/image-api.md`

## Reference map
- [Service configuration](references/configuration.md) covers setup, profile management and recovery.
- `references/prompting.md`: prompting principles.
- `references/sample-prompts.md`: copy/paste prompt recipes.
- `references/cli.md`: CLI usage via `scripts/image_gen.py`.
- `references/image-api.md`: API/CLI parameter reference.
- `scripts/image_gen.py`: CLI implementation.
- `scripts/remove_chroma_key.py`: chroma-key background removal helper for transparent output.
