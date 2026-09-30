"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { useForm, useFieldArray, Controller } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { createProduct, updateProduct, createVariant } from "@/lib/actions/products"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { QUICK_COMMERCE_ENABLED } from "@/lib/constants"
import { Plus, Upload, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { MediaUploader } from "@/components/admin/media-uploader"
import {
  DIFFICULTIES,
  ENVIRONMENTS,
  LIGHT_NEEDS,
  WATER_NEEDS,
} from "@/lib/plant-attributes"
import { parseFaqs } from "@/components/customer/product-faqs"

/**
 * The four attributes that are a straight pick from a fixed vocabulary.
 * Pet safety and the two free-text fields are rendered separately because
 * they are not — tri-state, a number, and a note respectively.
 */
const CARE_SELECTS = [
  { name: "lightNeed", label: "Light", options: LIGHT_NEEDS },
  { name: "waterNeed", label: "Water", options: WATER_NEEDS },
  { name: "environment", label: "Environment", options: ENVIRONMENTS },
  { name: "difficulty", label: "Difficulty", options: DIFFICULTIES },
] as const

const productSchema = z.object({
  name: z.string().min(1, "Name is required"),
  slug: z.string().min(1, "Slug is required"),
  description: z.string().optional(),
  shortDescription: z.string().optional(),
  careGuide: z.string().optional(),
  // The care panel is all strings in the form and converted on submit: a
  // Select cannot hold a number or a tri-state boolean, and "" is how the
  // admin says "not stated" for every one of them.
  wateringIntervalDays: z.string().optional(),
  lightNeed: z.string().optional(),
  waterNeed: z.string().optional(),
  environment: z.string().optional(),
  difficulty: z.string().optional(),
  petSafe: z.string().optional(),
  soilNote: z.string().optional(),
  // One item per line. A textarea beats a field array here: these are short
  // lines an admin writes in one go, and five "remove" buttons would be more
  // chrome than the content.
  buyingReasons: z.string().optional(),
  careTips: z.string().optional(),
  faqs: z.array(
    z.object({
      question: z.string(),
      answer: z.string(),
    })
  ),
  productTypeId: z.string().optional(),
  standardEnabled: z.boolean(),
  quickEnabled: z.boolean(),
  // Not .default([]) — that makes the field optional on the schema's input
  // type, which breaks zodResolver's generic inference for the whole form.
  // defaultValues supplies the empty array instead.
  quickZoneIds: z.array(z.string()),
  isFeatured: z.boolean(),
  seoTitle: z.string().optional(),
  seoDescription: z.string().optional(),
  categoryIds: z.array(z.string()),
  variants: z.array(
    z.object({
      name: z.string().min(1, "Variant name required"),
      sku: z.string().min(1, "SKU required"),
      price: z.string().min(1, "Price required"),
      comparePrice: z.string().optional(),
      quickPrice: z.string().optional(),
    })
  ),
})

type ProductFormValues = z.infer<typeof productSchema>

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

interface ExistingVariant {
  id: string
  name: string
  sku: string
  price: number | { toNumber(): number } | string
  comparePrice: number | { toNumber(): number } | string | null
  quickPrice: number | { toNumber(): number } | string | null
}

interface ProductFormProps {
  initialData?: {
    id: string
    name: string
    slug: string
    description: string | null
    shortDescription: string | null
    careGuide: string | null
    wateringIntervalDays: number | null
    lightNeed: string | null
    waterNeed: string | null
    environment: string | null
    difficulty: string | null
    petSafe: boolean | null
    soilNote: string | null
    buyingReasons: string[]
    careTips: string[]
    faqs: unknown
    productTypeId: string | null
    standardEnabled: boolean
    quickEnabled: boolean
    isFeatured: boolean
    seoTitle: string | null
    seoDescription: string | null
    categories: { category: { id: string; name: string } }[]
    variants: ExistingVariant[]
    quickZones: { serviceZoneId: string }[]
    media: {
      id: string
      url: string
      alt: string | null
      isPrimary: boolean
      sortOrder: number
    }[]
  }
  productTypes: { id: string; name: string; slug: string }[]
  categories: { id: string; name: string }[]
  quickZones: { id: string; name: string; city: string; cellCount: number }[]
}

export function ProductForm({
  initialData,
  productTypes,
  categories,
  quickZones,
}: ProductFormProps) {
  const router = useRouter()
  const [isSubmitting, setIsSubmitting] = useState(false)

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<ProductFormValues>({
    resolver: zodResolver(productSchema),
    defaultValues: {
      name: initialData?.name ?? "",
      slug: initialData?.slug ?? "",
      description: initialData?.description ?? "",
      shortDescription: initialData?.shortDescription ?? "",
      careGuide: initialData?.careGuide ?? "",
      wateringIntervalDays:
        initialData?.wateringIntervalDays != null
          ? String(initialData.wateringIntervalDays)
          : "",
      lightNeed: initialData?.lightNeed ?? "",
      waterNeed: initialData?.waterNeed ?? "",
      environment: initialData?.environment ?? "",
      difficulty: initialData?.difficulty ?? "",
      // "" not stated · "true" safe · "false" toxic
      petSafe:
        initialData?.petSafe == null ? "" : initialData.petSafe ? "true" : "false",
      soilNote: initialData?.soilNote ?? "",
      buyingReasons: (initialData?.buyingReasons ?? []).join("\n"),
      careTips: (initialData?.careTips ?? []).join("\n"),
      faqs: parseFaqs(initialData?.faqs),
      productTypeId: initialData?.productTypeId ?? "",
      standardEnabled: initialData?.standardEnabled ?? true,
      quickEnabled: initialData?.quickEnabled ?? false,
      quickZoneIds: initialData?.quickZones.map((z) => z.serviceZoneId) ?? [],
      isFeatured: initialData?.isFeatured ?? false,
      seoTitle: initialData?.seoTitle ?? "",
      seoDescription: initialData?.seoDescription ?? "",
      categoryIds: initialData?.categories.map((c) => c.category.id) ?? [],
      variants: [],
    },
  })

  const {
    fields: variantFields,
    append: appendVariant,
    remove: removeVariant,
  } = useFieldArray({ control, name: "variants" })

  const {
    fields: faqFields,
    append: appendFaq,
    remove: removeFaq,
  } = useFieldArray({ control, name: "faqs" })

  const watchedName = watch("name")

  useEffect(() => {
    if (!initialData && watchedName) {
      setValue("slug", slugify(watchedName))
    }
  }, [watchedName, initialData, setValue])

  async function onSubmit(values: ProductFormValues) {
    setIsSubmitting(true)
    try {
      const { variants, categoryIds, ...productData } = values

      // The care fields send null, not undefined, when blank: Prisma skips
      // undefined, so clearing a value the admin had set would otherwise
      // silently keep the old one.
      const orNull = (value: string | undefined) => value || null
      const days = parseInt(productData.wateringIntervalDays ?? "", 10)

      // Blank lines are how people separate thoughts while typing; they are
      // not list items.
      const toLines = (value: string | undefined) =>
        (value ?? "")
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean)

      const cleanData = {
        ...productData,
        productTypeId: productData.productTypeId || undefined,
        description: productData.description || undefined,
        shortDescription: productData.shortDescription || undefined,
        careGuide: productData.careGuide || undefined,
        seoTitle: productData.seoTitle || undefined,
        seoDescription: productData.seoDescription || undefined,
        wateringIntervalDays: Number.isFinite(days) && days > 0 ? days : null,
        lightNeed: orNull(productData.lightNeed),
        waterNeed: orNull(productData.waterNeed),
        environment: orNull(productData.environment),
        difficulty: orNull(productData.difficulty),
        petSafe: productData.petSafe ? productData.petSafe === "true" : null,
        soilNote: orNull(productData.soilNote),
        buyingReasons: toLines(productData.buyingReasons),
        careTips: toLines(productData.careTips),
        // A half-filled FAQ row is dropped rather than saved: an empty
        // question renders as a blank accordion header on the storefront.
        faqs: productData.faqs
          .map((faq) => ({
            question: faq.question.trim(),
            answer: faq.answer.trim(),
          }))
          .filter((faq) => faq.question && faq.answer),
        categoryIds: categoryIds.length > 0 ? categoryIds : undefined,
      }

      if (initialData) {
        await updateProduct(initialData.id, cleanData)
        for (const v of variants) {
          await createVariant({
            productId: initialData.id,
            name: v.name,
            sku: v.sku,
            price: parseFloat(v.price),
            comparePrice: v.comparePrice ? parseFloat(v.comparePrice) : undefined,
            quickPrice: v.quickPrice ? parseFloat(v.quickPrice) : undefined,
          })
        }
        toast.success("Product updated")
      } else {
        const product = await createProduct(cleanData)
        for (const v of variants) {
          await createVariant({
            productId: product.id,
            name: v.name,
            sku: v.sku,
            price: parseFloat(v.price),
            comparePrice: v.comparePrice ? parseFloat(v.comparePrice) : undefined,
            quickPrice: v.quickPrice ? parseFloat(v.quickPrice) : undefined,
          })
        }
        toast.success("Product created")
      }
      router.push("/admin/products")
    } catch {
      toast.error("Failed to save product")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)}>
      <Tabs defaultValue="general">
        <TabsList>
          <TabsTrigger value="general">General</TabsTrigger>
          <TabsTrigger value="variants">Variants</TabsTrigger>
          <TabsTrigger value="media">Media</TabsTrigger>
          <TabsTrigger value="pricing">Pricing</TabsTrigger>
          <TabsTrigger value="seo">SEO</TabsTrigger>
        </TabsList>

        {/* General Tab */}
        <TabsContent value="general" className="space-y-6 pt-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="name">Name</Label>
              <Input id="name" {...register("name")} />
              {errors.name && (
                <p className="text-sm text-destructive">
                  {errors.name.message}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="slug">Slug</Label>
              <Input id="slug" {...register("slug")} />
              {errors.slug && (
                <p className="text-sm text-destructive">
                  {errors.slug.message}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">Description</Label>
            <Textarea id="description" rows={4} {...register("description")} />
          </div>

          <div className="space-y-2">
            <Label htmlFor="shortDescription">Short Description</Label>
            <Textarea
              id="shortDescription"
              rows={2}
              {...register("shortDescription")}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="careGuide">Care Guide</Label>
            <Textarea id="careGuide" rows={3} {...register("careGuide")} />
          </div>

          {/* Structured care. These drive the product-page spec chips and the
              shop filters, so leaving one blank is a real choice: the product
              then never appears under that filter. Correct for a pot. */}
          <div className="space-y-3 rounded-lg border border-dashed p-4">
            <div>
              <Label id="care-attributes">Plant care attributes</Label>
              <p className="text-sm text-muted-foreground">
                Shown as chips on the product page and used by the shop filters.
                Leave blank for anything that is not a plant.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {CARE_SELECTS.map(({ name, label, options }) => (
                <div key={name} className="space-y-2">
                  <Label id={`care-${name}`}>{label}</Label>
                  <Controller
                    control={control}
                    name={name}
                    render={({ field }) => (
                      <Select
                        value={field.value ?? ""}
                        onValueChange={field.onChange}
                      >
                        <SelectTrigger aria-labelledby={`care-${name}`}>
                          <SelectValue placeholder="Not stated" />
                        </SelectTrigger>
                        <SelectContent>
                          {options.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </div>
              ))}

              <div className="space-y-2">
                <Label id="care-petSafe">Pet safety</Label>
                <Controller
                  control={control}
                  name="petSafe"
                  render={({ field }) => (
                    <Select
                      value={field.value ?? ""}
                      onValueChange={field.onChange}
                    >
                      <SelectTrigger aria-labelledby="care-petSafe">
                        <SelectValue placeholder="Not stated" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="true">
                          Safe around cats and dogs
                        </SelectItem>
                        <SelectItem value="false">Toxic if chewed</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="wateringIntervalDays">
                  Watering interval (days)
                </Label>
                {/* Also seeds the reminder schedule when a customer adds this
                    plant to My Plants — it had no admin field until now. */}
                <Input
                  id="wateringIntervalDays"
                  type="number"
                  min={1}
                  placeholder="e.g. 7"
                  {...register("wateringIntervalDays")}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="soilNote">Soil note</Label>
                <Input
                  id="soilNote"
                  placeholder="e.g. 90-day pre-fertilised"
                  {...register("soilNote")}
                />
              </div>
            </div>
          </div>

          {/* Product-page content: the reasons band, the care tips strip and
              the FAQ accordion. All three render nothing when left empty,
              which is the right state for a pot or a bag of soil. */}
          <div className="space-y-4 rounded-lg border border-dashed p-4">
            <div>
              <Label>Product page content</Label>
              <p className="text-sm text-muted-foreground">
                Shown further down the product page. Leave blank to hide the
                section entirely.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="buyingReasons">Reasons to buy</Label>
              <Textarea
                id="buyingReasons"
                rows={5}
                placeholder={"One per line, e.g.\nThick, shiny leaves add a pop of green\nSits well on desks and windowsills"}
                {...register("buyingReasons")}
              />
              <p className="text-xs text-muted-foreground">
                One per line. The heading counts them — write four and it says
                four.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="careTips">Care tips</Label>
              <Textarea
                id="careTips"
                rows={4}
                placeholder={"One per line, e.g.\nWipe the leaves monthly so they can breathe"}
                {...register("careTips")}
              />
              <p className="text-xs text-muted-foreground">
                Short, scannable lines. The long version belongs in Care Guide
                above.
              </p>
            </div>

            <div className="space-y-3">
              <Label>FAQs</Label>

              {faqFields.map((field, index) => (
                <div
                  key={field.id}
                  className="space-y-2 rounded-md border p-3"
                >
                  <div className="flex items-start gap-2">
                    <Input
                      placeholder="Question"
                      aria-label={`FAQ ${index + 1} question`}
                      {...register(`faqs.${index}.question`)}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove FAQ ${index + 1}`}
                      onClick={() => removeFaq(index)}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                  <Textarea
                    rows={2}
                    placeholder="Answer"
                    aria-label={`FAQ ${index + 1} answer`}
                    {...register(`faqs.${index}.answer`)}
                  />
                </div>
              ))}

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => appendFaq({ question: "", answer: "" })}
              >
                <Plus data-icon="inline-start" />
                Add FAQ
              </Button>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label id="product-type">Product type</Label>
              <Controller
                control={control}
                name="productTypeId"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={field.onChange}
                  >
                    <SelectTrigger aria-labelledby="product-type">
                      <SelectValue placeholder="Choose a type…" />
                    </SelectTrigger>
                    <SelectContent>
                      {productTypes.map((type) => (
                        <SelectItem key={type.id} value={type.id}>
                          {type.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          </div>

          <div className="space-y-3">
            <Label id="product-categories">Categories</Label>
            <Controller
              control={control}
              name="categoryIds"
              render={({ field }) => (
                <div
                  role="group"
                  aria-labelledby="product-categories"
                  className="grid gap-2 md:grid-cols-3"
                >
                  {categories.map((cat) => (
                    <label
                      key={cat.id}
                      className="flex items-center gap-2 text-sm"
                    >
                      <Checkbox
                        checked={field.value?.includes(cat.id)}
                        onCheckedChange={(checked: boolean) => {
                          if (checked) {
                            field.onChange([...(field.value || []), cat.id])
                          } else {
                            field.onChange(
                              (field.value || []).filter(
                                (id: string) => id !== cat.id
                              )
                            )
                          }
                        }}
                      />
                      {cat.name}
                    </label>
                  ))}
                  {categories.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                      No categories available
                    </p>
                  )}
                </div>
              )}
            />
          </div>

          <div className="flex gap-6">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={watch("standardEnabled")}
                onCheckedChange={(checked: boolean) =>
                  setValue("standardEnabled", checked)
                }
              />
              Standard Commerce
            </label>
            {QUICK_COMMERCE_ENABLED && (
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={watch("quickEnabled")}
                  onCheckedChange={(checked: boolean) => {
                    setValue("quickEnabled", checked);
                    // Turning Quick off clears the zone selection rather than
                    // leaving orphan rows that would reappear if it were
                    // switched back on months later.
                    if (!checked) setValue("quickZoneIds", []);
                  }}
                />
                Quick Commerce
              </label>
            )}
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={watch("isFeatured")}
                onCheckedChange={(checked: boolean) =>
                  setValue("isFeatured", checked)
                }
              />
              Featured
            </label>
          </div>

          {/* Quick assortment: which zones actually stock this product.
              Product.quickEnabled alone used to mean "Quick everywhere", with
              no way to run a different assortment per area. */}
          {QUICK_COMMERCE_ENABLED && watch("quickEnabled") && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Quick delivery zones</CardTitle>
                <p className="text-sm text-muted-foreground">
                  Pick the zones that stock this product. Leave none selected
                  and it will not appear in Quick anywhere.
                </p>
              </CardHeader>
              <CardContent>
                {quickZones.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No Quick-enabled zones yet — create one under Locations &
                    Zones first.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {quickZones.map((zone) => {
                      const selected = (watch("quickZoneIds") ?? []).includes(
                        zone.id
                      );
                      return (
                        <label
                          key={zone.id}
                          className="flex items-center gap-2 text-sm"
                        >
                          <Checkbox
                            checked={selected}
                            onCheckedChange={(checked: boolean) => {
                              const current = watch("quickZoneIds") ?? [];
                              setValue(
                                "quickZoneIds",
                                checked
                                  ? [...current, zone.id]
                                  : current.filter((id) => id !== zone.id)
                              );
                            }}
                          />
                          <span>{zone.name}</span>
                          <span className="text-xs text-muted-foreground">
                            {zone.city} · {zone.cellCount} cells
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Variants Tab */}
        <TabsContent value="variants" className="space-y-4 pt-4">
          {initialData?.variants && initialData.variants.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Existing Variants</CardTitle>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>SKU</TableHead>
                      <TableHead>Price</TableHead>
                      <TableHead>Compare Price</TableHead>
                      {QUICK_COMMERCE_ENABLED && (
                        <TableHead>Quick Price</TableHead>
                      )}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {initialData.variants.map((v) => (
                      <TableRow key={v.id}>
                        <TableCell>{v.name}</TableCell>
                        <TableCell className="font-mono text-sm">
                          {v.sku}
                        </TableCell>
                        <TableCell>₹{Number(v.price)}</TableCell>
                        <TableCell>
                          {v.comparePrice ? `₹${Number(v.comparePrice)}` : "—"}
                        </TableCell>
                        {QUICK_COMMERCE_ENABLED && (
                          <TableCell>
                            {v.quickPrice ? `₹${Number(v.quickPrice)}` : "—"}
                          </TableCell>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">
                {initialData ? "Add New Variants" : "Variants"}
              </CardTitle>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  appendVariant({
                    name: "",
                    sku: "",
                    price: "",
                    comparePrice: "",
                    quickPrice: "",
                  })
                }
              >
                <Plus />
                Add Variant
              </Button>
            </CardHeader>
            <CardContent>
              {variantFields.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>SKU</TableHead>
                      <TableHead>Price (₹)</TableHead>
                      <TableHead>Compare Price (₹)</TableHead>
                      {QUICK_COMMERCE_ENABLED && (
                        <TableHead>Quick Price (₹)</TableHead>
                      )}
                      <TableHead className="w-[50px]" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {variantFields.map((field, index) => (
                      <TableRow key={field.id}>
                        <TableCell>
                          <Input
                            {...register(`variants.${index}.name`)}
                            placeholder="Default"
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            {...register(`variants.${index}.sku`)}
                            placeholder="SKU-001"
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            step="0.01"
                            {...register(`variants.${index}.price`)}
                            placeholder="0"
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            step="0.01"
                            {...register(`variants.${index}.comparePrice`)}
                            placeholder="0"
                          />
                        </TableCell>
                        {QUICK_COMMERCE_ENABLED && (
                          <TableCell>
                            <Input
                              type="number"
                              step="0.01"
                              {...register(`variants.${index}.quickPrice`)}
                              placeholder="0"
                            />
                          </TableCell>
                        )}
                        <TableCell>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => removeVariant(index)}
                            aria-label={`Remove variant ${index + 1}`}
                          >
                            <Trash2 aria-hidden />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No variants added yet. Click &ldquo;Add Variant&rdquo; to
                  create one.
                </p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Media Tab */}
        <TabsContent value="media" className="pt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Media</CardTitle>
            </CardHeader>
            <CardContent>
              {/* This was a dashed box reading "Upload integration available
                  at /api/upload" while a complete, working `MediaUploader`
                  sat next to it with no caller. That placeholder is why the
                  catalogue has no photography: there was no way to add any. */}
              {initialData ? (
                <MediaUploader
                  productId={initialData.id}
                  existingMedia={initialData.media}
                />
              ) : (
                <div className="flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border p-12 text-center">
                  <Upload className="size-8 text-muted-foreground" aria-hidden />
                  <h3 className="font-medium">Save the product first</h3>
                  <p className="max-w-sm text-sm text-muted-foreground">
                    Images attach to a product, so there has to be one to
                    attach them to. Save, then come back to this tab.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Pricing Tab */}
        <TabsContent value="pricing" className="pt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Pricing</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Pricing is managed per variant. Go to the Variants tab to set
                individual prices.
              </p>
              {initialData?.variants && initialData.variants.length > 0 && (
                <div className="rounded-md border p-4">
                  <h4 className="mb-2 text-sm font-medium">Price Summary</h4>
                  <div className="space-y-1 text-sm text-muted-foreground">
                    {initialData.variants.map((v) => (
                      <div key={v.id} className="flex justify-between">
                        <span>{v.name}</span>
                        <span className="font-mono">₹{Number(v.price)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* SEO Tab */}
        <TabsContent value="seo" className="space-y-4 pt-4">
          <div className="space-y-2">
            <Label htmlFor="seoTitle">SEO Title</Label>
            <Input
              id="seoTitle"
              {...register("seoTitle")}
              placeholder="Enter SEO title..."
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="seoDescription">Meta Description</Label>
            <Textarea
              id="seoDescription"
              rows={3}
              {...register("seoDescription")}
              placeholder="Enter meta description..."
            />
          </div>
        </TabsContent>
      </Tabs>

      <div className="mt-6 flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting
            ? "Saving..."
            : initialData
              ? "Update Product"
              : "Create Product"}
        </Button>
      </div>
    </form>
  )
}
