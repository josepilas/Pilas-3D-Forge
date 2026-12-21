import { z } from 'zod'

// Stable node IDs are authoritative. Names allow checking a reimported GLB
// whose authoring tool stripped extras. A role alone never implies a joint.
const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/)
const label = z.string().trim().min(1).max(96)
const length = z.number().min(0).max(10000)
const face = z.enum(['x+', 'x-', 'y+', 'y-', 'z+', 'z-'])
const component = z.strictObject({
  id,
  role: label.optional(),
  required: z.boolean().optional(),
  nodeNames: z.array(label).max(12).optional(),
  requireGrounded: z
    .boolean()
    .optional()
    .describe('Require a path of verified supports or attachments to ground_contact'),
})
const relationship = z.strictObject({
  type: z.enum(['attached_to', 'ground_contact', 'rests_on', 'supports', 'clearance_from', 'within_bounds']),
  source: id,
  target: id.optional(),
  severity: z.enum(['WARNING', 'BLOCKER']).optional(),
  tolerance: length.optional(),
  maxGap: length.optional(),
  minGap: length.optional(),
  groundY: z.number().min(-10000).max(10000).optional(),
  faces: z
    .array(face)
    .min(1)
    .max(6)
    .optional()
    .describe('World bounding faces for within_bounds, default all six'),
})

export const assemblySchema = z
  .strictObject({
    assetType: label.optional(),
    units: z.literal('meters').optional(),
    upAxis: z.literal('Y').optional(),
    tolerance: length.optional(),
    components: z.array(component).min(1).max(512),
    relationships: z.array(relationship).max(512),
  })
  .superRefine(({ components, relationships }, ctx) => {
    const ids = new Set(components.map((c) => c.id))
    if (ids.size !== components.length) ctx.addIssue({ code: 'custom', message: 'Duplicate component ID' })
    relationships.forEach(({ type, source, target, faces, minGap, maxGap, groundY }, index) => {
      const fail = (message: string) =>
        ctx.addIssue({ code: 'custom', path: ['relationships', index], message })
      if (!ids.has(source)) fail('Unknown source component')
      if (type === 'ground_contact') {
        if (target) fail('Ground contact has no target')
      } else if (!target || !ids.has(target) || source === target) fail('Specify a distinct known target')
      if (type !== 'ground_contact' && groundY !== undefined) fail('groundY requires ground_contact')
      if (type !== 'within_bounds' && faces) fail('faces requires within_bounds')
      if (type !== 'clearance_from' && minGap !== undefined) fail('minGap requires clearance_from')
      if (maxGap !== undefined && !['rests_on', 'supports', 'attached_to'].includes(type))
        fail('maxGap requires rests_on, supports or attached_to')
    })
  })
export type AssemblySpec = z.infer<typeof assemblySchema>
