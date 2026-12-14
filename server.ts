import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { sanitizeBlueprintFromAI } from './src/utils/geometryMath';
import { rankBySimilarity } from './src/utils/vectorMath';
import type { ModelBlueprint } from './src/types/model3d';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getDecisionsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatApiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|PERMISSION_DENIED|403/i.test(msg)) {
    return {
      status: 403,
      message: 'API key permission error. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(msg)) {
    return {
      status: 429,
      message: 'Rate limit reached on the free Gemini tier. Please wait a moment and try again.',
    };
  }
  if (/GEMINI_API_KEY is not configured/i.test(msg)) {
    return { status: 503, message: msg };
  }
  return { status: 500, message: msg || 'Upstream Gemini request failed.' };
}

const BLUEPRINT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    name: { type: Type.STRING },
    category: { type: Type.STRING },
    description: { type: Type.STRING },
    symmetryAxis: { type: Type.STRING },
    mathNotes: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    parts: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          name: { type: Type.STRING },
          role: { type: Type.STRING },
          geometry: { type: Type.STRING },
          position: { type: Type.ARRAY, items: { type: Type.NUMBER } },
          rotation: { type: Type.ARRAY, items: { type: Type.NUMBER } },
          scale: { type: Type.ARRAY, items: { type: Type.NUMBER } },
          explodeVector: { type: Type.ARRAY, items: { type: Type.NUMBER } },
          dimensions: {
            type: Type.OBJECT,
            properties: {
              width: { type: Type.NUMBER },
              height: { type: Type.NUMBER },
              depth: { type: Type.NUMBER },
              radiusTop: { type: Type.NUMBER },
              radiusBottom: { type: Type.NUMBER },
              radius: { type: Type.NUMBER },
              tube: { type: Type.NUMBER },
              length: { type: Type.NUMBER },
              radialSegments: { type: Type.INTEGER },
              lathePoints: {
                type: Type.ARRAY,
                items: { type: Type.ARRAY, items: { type: Type.NUMBER } },
              },
              extrudePoints: {
                type: Type.ARRAY,
                items: { type: Type.ARRAY, items: { type: Type.NUMBER } },
              },
              extrudeDepth: { type: Type.NUMBER },
              bevelThickness: { type: Type.NUMBER },
              bevelSize: { type: Type.NUMBER },
              tubePoints: {
                type: Type.ARRAY,
                items: { type: Type.ARRAY, items: { type: Type.NUMBER } },
              },
              tubeRadius: { type: Type.NUMBER },
              tubeClosed: { type: Type.BOOLEAN },
            },
          },
          material: {
            type: Type.OBJECT,
            properties: {
              color: { type: Type.STRING },
              roughness: { type: Type.NUMBER },
              metalness: { type: Type.NUMBER },
              clearcoat: { type: Type.NUMBER },
              emissive: { type: Type.STRING },
              emissiveIntensity: { type: Type.NUMBER },
              opacity: { type: Type.NUMBER },
              finish: { type: Type.STRING },
            },
            required: ['color', 'roughness', 'metalness', 'finish'],
          },
        },
        required: ['id', 'name', 'role', 'geometry', 'position', 'rotation', 'scale', 'dimensions', 'material', 'explodeVector'],
      },
    },
  },
  required: ['name', 'category', 'description', 'symmetryAxis', 'mathNotes', 'parts'],
};

// In-memory embedding cache for specimen catalog items
const catalogEmbeddingCache = new Map<string, number[]>();

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, tier: 'free', models: ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-embedding-2', 'gemini-decision-1'] });
  });

  /**
   * 1. Image-to-3D Mathematical Reconstruction (gemini-4-hydrogen)
   */
  app.post('/api/reconstruct-3d', async (req, res) => {
    try {
      const { imageBase64, mimeType, metrics, userGuidance, targetEngine } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        metrics?: Record<string, unknown>;
        userGuidance?: string;
        targetEngine?: string;
      };

      if (!imageBase64 || !mimeType) {
        res.status(400).json({ error: 'Please upload a reference image before running 3D reconstruction.' });
        return;
      }

      const ai = getAiClient();

      const prompt = `You are a computational 3D photogrammetry & CAD geometry engineer.
Analyze the attached reference image AND its extracted pixel-contour photogrammetry measurements below, then synthesize an ultra-accurate, game-engine-ready parametric 3D model blueprint in right-handed Y-up meters (total height around 0.8m–1.4m, sitting flush at y=0).

Extracted Photogrammetry Contour Data:
${JSON.stringify(metrics ?? {}, null, 2)}

Target Game Engine: ${targetEngine ?? 'godot'}
User Notes: ${userGuidance?.trim() ? userGuidance.trim() : 'Match silhouette, proportions, part hierarchy, and PBR surface finishes accurately.'}

Strict Mathematical Rules:
1. Build a composite assembly of 7 to 13 distinct named parts covering:
   - "primary" silhouette body (prefer "lathe" with 7-12 [radius, y] profile points for revolved/cylindrical subjects, or "extrude" with beveled 2D [x, y] polygon contour points for angular/profiled hulls/tools/vehicles).
   - "secondary" structural parts (handles via "tube" with 3D [x,y,z] spline points, wings, legs, collars, rings, mounts, caps).
   - "accent" mechanical details (lenses, trim rings, buttons, vents, studs, fasteners, glowing indicators).
2. Geometry allowed: "box", "cylinder", "cone", "sphere", "torus", "capsule", "lathe", "extrude", "tube".
3. Never build a single primitive! Every component must connect cleanly with mathematically consistent coordinates (no detached floating parts).
4. Vary PBR roughness by >= 0.25 between adjacent materials and match the dominant hex colors from the image.
5. Allowed finish values: "anodized_metal", "brushed_steel", "matte_polymer", "ceramic_glaze", "optical_glass", "rubber_grip", "wood_grain", "painted_alloy".
6. Provide meaningful "explodeVector" [x, y, z] offsets so an exploded-view slider separates parts outward cleanly.
7. Include 3-4 concise "mathNotes" explaining the exact geometric proportions, symmetry, and material calibration solved from the image.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            { inlineData: { data: imageBase64, mimeType } },
            { text: prompt },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
          responseMimeType: 'application/json',
          responseSchema: BLUEPRINT_SCHEMA,
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);
      const blueprint = sanitizeBlueprintFromAI(parsed);
      if (blueprint.parts.length === 0) {
        throw new Error('Model returned an empty part list. Please try another reference image.');
      }
      res.json({ blueprint });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  /**
   * 2. Sort, Score & Decide — Calibrated 3D Asset Quality Audit (gemini-decision-1 via Decisions API)
   */
  app.post('/api/decisions/audit', async (req, res) => {
    try {
      const { blueprint, imageBase64, mimeType, engine } = req.body as {
        blueprint?: ModelBlueprint;
        imageBase64?: string;
        mimeType?: string;
        engine?: string;
      };

      if (!blueprint || !Array.isArray(blueprint.parts)) {
        res.status(400).json({ error: 'A valid 3D blueprint is required for audit.' });
        return;
      }

      const decisionsAi = getDecisionsClient();
      const compactSpec = {
        name: blueprint.name,
        category: blueprint.category,
        targetEngine: engine ?? 'godot',
        symmetryAxis: blueprint.symmetryAxis,
        targetDimensions: blueprint.targetDimensions,
        partCount: blueprint.parts.length,
        parts: blueprint.parts.map((p) => ({
          name: p.name,
          role: p.role,
          geometry: p.geometry,
          position: p.position,
          finish: p.material.finish,
          roughness: p.material.roughness,
          metalness: p.material.metalness,
        })),
      };

      const inputBlocks: Array<Record<string, unknown>> = [
        {
          type: 'text',
          text: `3D Game Asset Blueprint Specification for ${engine ?? 'godot'}:\n${JSON.stringify(compactSpec)}\n`,
        },
      ];

      if (imageBase64 && mimeType) {
        inputBlocks.push({
          type: 'image',
          data: imageBase64,
          mime_type: mimeType,
          resolution: 'medium',
        });
      }

      const accuracyCriteria = [
        'Rough blockout: missing core silhouette proportions or major components.',
        'Basic structure: overall proportions recognizable but lacks secondary detail.',
        'Solid game prop: clear silhouette, logical sub-parts, and realistic PBR roughness contrast.',
        'High-fidelity asset: multi-tier hierarchy with lathe/extrude/tube craftsmanship and accurate proportions.',
        'Production hero asset: complete mechanical accuracy, balanced silhouette tiers, and crisp PBR material separation.',
      ];

      const result = await decisionsAi.decisions.create({
        model: 'gemini-decision-1',
        input: inputBlocks as never,
        questions: {
          is_game_ready: {
            type: 'noul',
            instructions:
              'Is this multi-part 3D blueprint well-proportioned and structurally ready for real-time game engine import?',
            criteria: {
              true_description: 'Cohesive multi-part hierarchy, grounded dimensions, and sensible PBR materials.',
              false_description: 'Broken geometry, missing key components, or ungrounded placeholder box.',
            },
          },
          needs_lod_decimation: {
            type: 'noul',
            instructions:
              'Does this 3D asset have enough geometric complexity (many curved lathe/tube/torus parts) that generating an LOD1 mesh is recommended for mobile or VR targets?',
            criteria: {
              true_description: 'Complex multi-part silhouette with 10+ curved sub-assemblies.',
              false_description: 'Already lightweight and low-poly enough for single-LOD mobile use.',
            },
          },
          asset_category: {
            type: 'choice',
            instructions: 'Which game development asset category best classifies this 3D model?',
            criteria: {
              hero_prop: 'Close-up interactive item, optical device, gadget, or tableware.',
              vehicle_robotics: 'Drone, vehicle, mech, or mechanical transport.',
              environment_prop: 'Lantern, architectural fixture, furniture, or world dressing.',
              weapon_tool: 'Handheld tool, instrument, or equipment.',
              other: 'Any asset outside the categories above.',
            },
          },
          pipeline_fit: {
            type: 'choice',
            instructions: 'Which real-time shader pipeline best matches this model’s surface materials?',
            criteria: {
              pbr_metallic_roughness: 'Standard glTF 2.0 metallic-roughness workflow.',
              physical_clearcoat_glass: 'Advanced PBR with optical glass transmission and clearcoat layers.',
              hard_surface_cad: 'Precision machined industrial alloy and brushed metal shaders.',
              stylized_matte: 'Low-specular matte ceramic, wood, or stylized polymer shading.',
            },
          },
          silhouette_accuracy: {
            type: 'score',
            instructions:
              'Rate the structural craftsmanship and silhouette fidelity of this 3D blueprint (and against the reference image if attached).',
            criteria: accuracyCriteria,
          },
        },
      });

      const answers = result.answers;
      if (!answers) {
        res.status(400).json({ error: 'Decision evaluation was blocked or returned no answers.' });
        return;
      }

      const ready = answers.is_game_ready;
      const lod = answers.needs_lod_decimation;
      const cat = answers.asset_category;
      const pipe = answers.pipeline_fit;
      const acc = answers.silhouette_accuracy;

      const maxScore = accuracyCriteria.length - 1;
      const topScoreKey =
        acc?.type === 'score'
          ? Object.entries(acc.probabilities).sort(([, a], [, b]) => b - a)[0]?.[0]
          : undefined;

      res.json({
        audit: {
          isGameReady: {
            probability: ready?.type === 'noul' ? ready.noul : 0.5,
            confidence: ready?.type === 'noul' ? ready.confidence : 0.5,
            passed: ready?.type === 'noul' ? ready.noul >= 0.55 : false,
          },
          needsLodDecimation: {
            probability: lod?.type === 'noul' ? lod.noul : 0.5,
            confidence: lod?.type === 'noul' ? lod.confidence : 0.5,
            recommended: lod?.type === 'noul' ? lod.noul >= 0.55 : false,
          },
          assetCategory: {
            choice: cat?.type === 'choice' ? cat.choice : 'other',
            confidence: cat?.type === 'choice' ? cat.confidence : 0,
            probabilities: cat?.type === 'choice' ? cat.probabilities : {},
          },
          pipelineFit: {
            choice: pipe?.type === 'choice' ? pipe.choice : 'pbr_metallic_roughness',
            confidence: pipe?.type === 'choice' ? pipe.confidence : 0,
            probabilities: pipe?.type === 'choice' ? pipe.probabilities : {},
          },
          silhouetteAccuracy: {
            score: acc?.type === 'score' ? Number(acc.score.toFixed(2)) : 0,
            maxScore,
            normalizedPct: acc?.type === 'score' ? Math.round((acc.score / maxScore) * 100) : 0,
            topLabel:
              acc?.type === 'score' && topScoreKey ? acc.legend[topScoreKey] ?? '' : '',
            confidence: acc?.type === 'score' ? acc.confidence : 0,
            probabilities: acc?.type === 'score' ? acc.probabilities : {},
            legend: acc?.type === 'score' ? acc.legend : {},
          },
        },
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  /**
   * 3. Editable Layered Technical Blueprint / Decal SVG Synthesis (gemini-4-hydrogen, free tier)
   */
  app.post('/api/layers/generate-svg', async (req, res) => {
    try {
      const { blueprint, promptStyle, imageBase64, mimeType } = req.body as {
        blueprint?: ModelBlueprint;
        promptStyle?: string;
        imageBase64?: string;
        mimeType?: string;
      };

      if (!blueprint) {
        res.status(400).json({ error: 'Active 3D blueprint is required to generate layered SVG schematics.' });
        return;
      }

      const ai = getAiClient();
      const partsSummary = blueprint.parts.map((p) => `${p.name} (${p.geometry}, ${p.material.color})`).join('; ');
      const prompt = `Create a clean, precision-engineered, editable multi-layer SVG (viewBox="0 0 720 420") technical orthographic blueprint and UV decal schematic for "${blueprint.name}" (${blueprint.category}).
Dimensions: ${blueprint.targetDimensions.width}m W x ${blueprint.targetDimensions.height}m H x ${blueprint.targetDimensions.depth}m D.
Parts: ${partsSummary}.
Visual style request: ${promptStyle?.trim() || 'Architectural CAD orthographic elevation + isometric detail callouts on dark slate #0d1219'}.

STRICT SVG REQUIREMENTS:
1. Return ONLY valid raw <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 420" width="720" height="420">...</svg> markup with NO markdown fences or commentary.
2. Organize into 5 to 6 top-level <g> layers, each with a unique id and data-layer-name attribute:
   - <g id="layer-canvas" data-layer-name="Blueprint Canvas">
   - <g id="layer-grid" data-layer-name="Measurement Grid">
   - <g id="layer-silhouette" data-layer-name="Primary Silhouette">
   - <g id="layer-details" data-layer-name="Mechanical Sub-Parts">
   - <g id="layer-callouts" data-layer-name="Dimensions & Labels">
3. Include clear, editable <text> elements for title, scale, and part callouts.
4. No <script>, no external hrefs, no onload handlers.`;

      const contentParts: Array<Record<string, unknown>> = [{ text: prompt }];
      if (imageBase64 && mimeType) {
        contentParts.unshift({ inlineData: { data: imageBase64, mimeType } });
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts: contentParts as never },
      });

      const text = (response.text ?? '').trim();
      const svgMatch = text.match(/<svg[\s\S]*<\/svg>/i);
      if (!svgMatch) {
        throw new Error('Model did not return valid SVG markup. Please try again.');
      }

      res.json({ svg: svgMatch[0] });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  /**
   * 4. Analyze Docs & Files (.pdf, .docx, .xlsx, .pptx) via gemini-4-hydrogen
   */
  app.post('/api/docs/analyze', async (req, res) => {
    try {
      const { fileBase64, mimeType, fileName, question } = req.body as {
        fileBase64?: string;
        mimeType?: string;
        fileName?: string;
        question?: string;
      };

      if (!fileBase64 || !mimeType) {
        res.status(400).json({ error: 'Please upload a PDF, Word (.docx), Excel (.xlsx), or PowerPoint (.pptx) file.' });
        return;
      }

      const ai = getAiClient();
      const prompt = `Analyze the attached document ("${fileName ?? 'uploaded-spec'}") for 3D modeling and game asset engineering specifications.
Extract:
- A crisp 2-3 sentence summary of what the document specifies.
- Any physical dimensions converted to meters (widthM, heightM, depthM) plus measurement notes.
- Any polygon / triangle count budget or LOD target mentioned.
- Surface materials / finishes referenced.
- Up to 6 structured key specification bullet points.
${question?.trim() ? `Also answer this specific user question grounded strictly in the document: "${question.trim()}"` : ''}`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            { inlineData: { data: fileBase64, mimeType } },
            { text: prompt },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              extractedDimensions: {
                type: Type.OBJECT,
                properties: {
                  widthM: { type: Type.NUMBER },
                  heightM: { type: Type.NUMBER },
                  depthM: { type: Type.NUMBER },
                  notes: { type: Type.STRING },
                },
                required: ['notes'],
              },
              polycountBudget: { type: Type.STRING },
              materials: { type: Type.ARRAY, items: { type: Type.STRING } },
              keySpecs: { type: Type.ARRAY, items: { type: Type.STRING } },
              answer: { type: Type.STRING },
            },
            required: ['summary', 'extractedDimensions', 'materials', 'keySpecs'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({
        analysis: {
          fileName: fileName ?? 'Document',
          ...parsed,
        },
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  /**
   * 5. Smart Search & Match (gemini-embedding-2 cosine similarity)
   */
  app.post('/api/search/match', async (req, res) => {
    try {
      const { queryText, imageBase64, mimeType, catalog } = req.body as {
        queryText?: string;
        imageBase64?: string;
        mimeType?: string;
        catalog?: Array<{ id: string; name: string; category: string; description: string }>;
      };

      if (!queryText?.trim() && !imageBase64) {
        res.status(400).json({ error: 'Enter a search description or attach an image to match.' });
        return;
      }

      if (!Array.isArray(catalog) || catalog.length === 0) {
        res.status(400).json({ error: 'Catalog is empty.' });
        return;
      }

      const ai = getAiClient();

      // Embed the query (text, image, or multimodal combination)
      const queryContents: Array<string | { inlineData: { data: string; mimeType: string } }> = [];
      if (queryText?.trim()) queryContents.push(queryText.trim());
      if (imageBase64 && mimeType) {
        queryContents.push({ inlineData: { data: imageBase64, mimeType } });
      }

      const queryRes = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: queryContents.length === 1 ? queryContents[0] : queryContents,
      });

      const queryVectors = queryRes.embeddings?.map((e) => e.values ?? []).filter((v) => v.length > 0) ?? [];
      if (queryVectors.length === 0) {
        throw new Error('Embedding service returned empty query vector.');
      }

      // Average multimodal query vectors if both text and image were passed
      const dim = queryVectors[0].length;
      const queryVector = new Array<number>(dim).fill(0);
      for (const vec of queryVectors) {
        for (let i = 0; i < dim; i++) queryVector[i] += vec[i] / queryVectors.length;
      }

      // Embed any uncached catalog entries
      const uncached = catalog.filter((item) => !catalogEmbeddingCache.has(item.id));
      if (uncached.length > 0) {
        const texts = uncached.map((c) => `${c.name}. Category: ${c.category}. ${c.description}`);
        const catRes = await ai.models.embedContent({
          model: 'gemini-embedding-2',
          contents: texts,
        });
        const embs = catRes.embeddings ?? [];
        uncached.forEach((item, idx) => {
          const vals = embs[idx]?.values;
          if (vals && vals.length > 0) {
            catalogEmbeddingCache.set(item.id, vals);
          }
        });
      }

      const entries = catalog
        .map((item) => ({ item, vector: catalogEmbeddingCache.get(item.id) ?? [] }))
        .filter((e) => e.vector.length > 0);

      const ranked = rankBySimilarity(queryVector, entries);
      res.json({
        model: 'gemini-embedding-2',
        matches: ranked.map((r) => ({
          id: r.item.id,
          name: r.item.name,
          category: r.item.category,
          similarity: r.similarity,
          matchPercent: r.matchPercent,
        })),
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  /**
   * 6. Free-Tier Web Reference & Material Research (gemini-4-hydrogen + Google Search Grounding)
   */
  app.post('/api/research/specs', async (req, res) => {
    try {
      const { query, assetName } = req.body as { query?: string; assetName?: string };
      const topic = query?.trim() || `Real-world physical dimensions and PBR surface roughness values for ${assetName ?? '3D prop'}`;

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Perform technical 3D asset reference research for: "${topic}".
Provide:
1. A concise technical summary with real-world engineering dimensions (in millimeters/meters).
2. A clear bulleted list under "Dimensions:" with exact standard measurements.
3. A clear bulleted list under "PBR Materials:" with material name, recommended PBR roughness (0.0–1.0), metalness (0.0–1.0), and brief shader note.`,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const rawText = (response.text ?? '').trim();
      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const sources = chunks
        .map((c) => c.web)
        .filter((w): w is { uri: string; title?: string } => Boolean(w?.uri))
        .map((w) => ({ title: w.title || w.uri, uri: w.uri }));

      // Deduplicate sources by URI
      const uniqueSources = Array.from(new Map(sources.map((s) => [s.uri, s])).values()).slice(0, 8);

      const lines = rawText.split('\n').map((l) => l.trim()).filter(Boolean);
      const dimensionsFound = lines
        .filter((l) => /^[-*•]/.test(l) && /\b(mm|cm|m|inch|in|kg|diameter|height|width|length)\b/i.test(l))
        .map((l) => l.replace(/^[-*•]\s*/, ''))
        .slice(0, 6);

      res.json({
        research: {
          query: topic,
          summary: rawText,
          dimensionsFound,
          materialRecommendations: [],
          sources: uniqueSources,
          steps: [
            'Formulated engineering measurement & PBR material queries',
            `Retrieved ${uniqueSources.length} grounded web reference source${uniqueSources.length === 1 ? '' : 's'}`,
            'Synthesized calibrated dimensions and shader parameters via Gemini 4 Flash',
          ],
        },
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  /**
   * 7. Multi-Turn 3D Technical Assistant Chatbot (gemini-4-hydrogen / gemini-3.5-flash-lite)
   */
  app.post('/api/chat', async (req, res) => {
    try {
      const { messages, modelChoice, activeBlueprintSummary } = req.body as {
        messages?: Array<{ role: 'user' | 'model'; text: string }>;
        modelChoice?: 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite';
        activeBlueprintSummary?: string;
      };

      if (!Array.isArray(messages) || messages.length === 0) {
        res.status(400).json({ error: 'Please type a message.' });
        return;
      }

      const selectedModel =
        modelChoice === 'gemini-3.5-flash-lite' ? 'gemini-3.5-flash-lite' : 'gemini-4-hydrogen';

      const ai = getAiClient();
      const contents = messages.map((m) => ({
        role: m.role === 'model' ? 'model' : 'user',
        parts: [{ text: m.text }],
      }));

      const systemInstruction = `You are MeshForge Assistant, a senior 3D technical artist and game-engine pipeline engineer (Unity, Unreal Engine 5, Godot 4, Blender, Three.js).
Help the user refine 3D proportions, PBR roughness/metalness values, topology/LOD optimization, UV mapping, and engine-specific coordinate transforms.
Keep answers concise, practical, and mathematically precise.
Active 3D Model Context:
${activeBlueprintSummary ?? 'No active model summary provided.'}`;

      const response = await ai.models.generateContent({
        model: selectedModel,
        contents,
        config: {
          systemInstruction,
        },
      });

      res.json({
        reply: (response.text ?? '').trim() || 'No response generated.',
        modelUsed: selectedModel,
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Vite middleware in dev; static dist in production
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MeshForge Studio listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MeshForge server:', err);
  process.exit(1);
});
