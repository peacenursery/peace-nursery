"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useForm, useFieldArray, Controller } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { createProduct, updateProduct, createVariant } from "@/lib/actions/products"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { EmptyRow, Notice, Panel } from "@/components/admin/page-header"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Button, buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { UnsavedGuard } from "@/components/shared/unsaved-guard"
import { errorText } from "@/lib/user-error"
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

import { Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { MediaUploader } from "@/components/admin/media-uploader"
import { ChannelPicker } from "@/components/shared/selling-panel"
import { ProductPreview } from "@/components/admin/product-preview"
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
  deliveryRestriction: z.enum(["NONE", "LOCAL_ONLY"]),
  sellChannel: z.enum(["BOTH", "ONLINE", "SHOP"]),
  isFeatured: z.boolean(),
  seoTitle: z.string().optional(),
  seoDescription: z.string().optional(),
  categoryIds: z.array(z.string()),
  variants: z.array(
    z.object({
      name: z.string().min(1, "Name this size"),
      sku: z.string().min(1, "Enter a SKU"),
      price: z.string().refine((v) => Number(v) > 0, "Enter a price"),
      comparePrice: z.string().optional(),
      shopPrice: z.string().optional(),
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
    deliveryRestriction: string
    sellChannel: string
    kind: string
    ownerOutlet: { name: string } | null
    isFeatured: boolean
    seoTitle: string | null
    seoDescription: string | null
    categories: { category: { id: string; name: string } }[]
    variants: ExistingVariant[]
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
}

export function ProductForm({
  initialData,
  productTypes,
  categories,
}: ProductFormProps) {
  const router = useRouter()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [tab, setTab] = useState("general")
  const [error, setError] = useState<string | null>(null)

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isDirty },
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
      deliveryRestriction:
        initialData?.deliveryRestriction === "LOCAL_ONLY" ? "LOCAL_ONLY" : "NONE",
      sellChannel: (initialData?.sellChannel ?? "BOTH") as ProductFormValues["sellChannel"],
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

  const channel = watch("sellChannel")
  const watchedName = watch("name")

  useEffect(() => {
    if (!initialData && watchedName) {
      setValue("slug", slugify(watchedName))
    }
  }, [watchedName, initialData, setValue])

  async function onSubmit(values: ProductFormValues) {
    setIsSubmitting(true)
    setError(null)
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
        categoryIds,
      }

      const saved = initialData ?? (await createProduct(cleanData))
      if (initialData) await updateProduct(initialData.id, cleanData)
      try {
        for (const v of variants) {
          await createVariant({
            productId: saved.id,
            name: v.name,
            sku: v.sku,
            price: parseFloat(v.price),
            comparePrice: v.comparePrice ? parseFloat(v.comparePrice) : undefined,
            shopPrice: v.shopPrice ? parseFloat(v.shopPrice) : undefined,
          })
          // Saved: off the list, so trying again doesn't add it twice.
          removeVariant(0)
        }
      } catch (e) {
        setTab("variants")
        const why = errorText(e, "a size couldn't be added")
        // The product exists now: carry on there instead of creating it again.
        if (!initialData) {
          toast.error(`The product is created, but ${why}. Add the size here.`)
          router.replace(`/admin/products/${saved.id}`)
        } else setError(`The details are saved, but this size isn't: ${why}`)
        return
      }
      toast.success(initialData ? "Product saved" : "Product created")
      router.push("/admin/products")
      router.refresh()
    } catch (e) {
      setError(errorText(e, "Couldn't save the product. Nothing was changed."))
    } finally {
      setIsSubmitting(false)
    }
  }

  const v = watch()

  return (
    <form
      onSubmit={handleSubmit(onSubmit, (wrong) => {
        // Go to the tab the problem is on: it may not be the one showing.
        setTab(wrong.name || wrong.slug ? "general" : "variants")
        setError("Some details are missing or wrong. They're marked above.")
        // The form focuses the field itself; this brings it into view once its tab is drawn.
        setTimeout(() => document.querySelector<HTMLElement>('form [aria-invalid="true"]')?.scrollIntoView({ block: "center" }), 100)
      })}
      className="space-y-6"
    >
      <UnsavedGuard dirty={isDirty && !isSubmitting} />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 xl:grid-cols-[minmax(0,1fr)_18rem]">
      <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
        <TabsList>
          <TabsTrigger value="general">General</TabsTrigger>
          <TabsTrigger value="variants">Variants</TabsTrigger>
          <TabsTrigger value="media">Media</TabsTrigger>
          <TabsTrigger value="seo">SEO</TabsTrigger>
        </TabsList>

        <TabsContent value="general" className="space-y-6 pt-4">
          {initialData?.kind === "OUTLET" && (
            <Notice title={`Sold by ${initialData.ownerOutlet?.name ?? "a shop"}`}>
              Its price is the shop&apos;s. Review the content, then publish
              or reject it from the products list.
            </Notice>
          )}

          <Panel title="Basics" bodyClassName="space-y-4 p-5">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="name">Name</Label>
                <Input id="name" aria-required="true" aria-invalid={!!errors.name} {...register("name")} />
                {errors.name && (
                  <p className="text-sm text-destructive">
                    {errors.name.message}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="slug">Slug</Label>
                <Input id="slug" aria-required="true" aria-invalid={!!errors.slug} {...register("slug")} />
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
              <Label htmlFor="shortDescription">Short description</Label>
              <Textarea
                id="shortDescription"
                rows={2}
                {...register("shortDescription")}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="careGuide">Care guide</Label>
              <Textarea id="careGuide" rows={3} {...register("careGuide")} />
            </div>
          </Panel>

          {/* Structured care. These drive the product-page spec chips and the
              shop filters, so leaving one blank is a real choice: the product
              then never appears under that filter. Correct for a pot. */}
          <Panel
            title="Plant care"
            description="Chips on the product page and the shop filters. Leave blank for anything that isn't a plant."
          >
            <div className="grid gap-4 md:grid-cols-2">
              {CARE_SELECTS.map(({ name, label, options }) => (
                <div key={name} className="space-y-2">
                  <Label id={`care-${name}`}>{label}</Label>
                  <Controller
                    control={control}
                    name={name}
                    render={({ field }) => (
                      <Select
                        items={Object.fromEntries(
                          options.map((o) => [o.value, o.label])
                        )}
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
                      items={{
                        true: "Safe around cats and dogs",
                        false: "Toxic if chewed",
                      }}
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
                    plant to My Plants. */}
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
          </Panel>

          {/* Product-page content: the reasons band, the care tips strip and
              the FAQ accordion. All three render nothing when left empty,
              which is the right state for a pot or a bag of soil. */}
          <Panel
            title="Product page content"
            description="Further down the product page. Leave a section blank to hide it."
            bodyClassName="space-y-4 p-5"
          >
            <div className="space-y-2">
              <Label htmlFor="buyingReasons">Reasons to buy</Label>
              <Textarea
                id="buyingReasons"
                rows={5}
                placeholder={"One per line, e.g.\nThick, shiny leaves add a pop of green\nSits well on desks and windowsills"}
                {...register("buyingReasons")}
              />
              <p className="text-xs text-muted-foreground">
                One per line. The heading counts them.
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
                Short lines. The long version belongs in Care guide.
              </p>
            </div>

            <div className="space-y-3">
              <Label>FAQs</Label>

              {faqFields.map((field, index) => (
                <div key={field.id} className="space-y-2 rounded-md border p-3">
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
          </Panel>

          <Panel title="Catalogue and delivery" bodyClassName="space-y-4 p-5">
            <div className="space-y-2 md:w-96">
              <Label id="product-type">Product type</Label>
              <Controller
                control={control}
                name="productTypeId"
                render={({ field }) => (
                  <Select
                    items={Object.fromEntries(
                      productTypes.map((t) => [t.id, t.name])
                    )}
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
                        className="flex min-h-8 items-center gap-2 text-sm"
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
                        No categories yet.
                      </p>
                    )}
                  </div>
                )}
              />
            </div>

            <div className="space-y-2">
              <Label id="delivery-restriction">Delivery</Label>
              <Controller
                control={control}
                name="deliveryRestriction"
                render={({ field }) => (
                  <Select
                    items={{
                      NONE: "Local delivery or courier",
                      LOCAL_ONLY: "Local delivery only — never by courier",
                    }}
                    value={field.value}
                    onValueChange={(v) => v && field.onChange(v)}
                  >
                    <SelectTrigger aria-labelledby="delivery-restriction" className="md:w-96">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="NONE">Local delivery or courier</SelectItem>
                      <SelectItem value="LOCAL_ONLY">
                        Local delivery only — never by courier
                      </SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
              <p className="text-xs text-muted-foreground">
                Large or fragile plants should be local only.
              </p>
            </div>

            <label className="flex min-h-8 items-center gap-2 text-sm">
              <Checkbox
                checked={watch("isFeatured")}
                onCheckedChange={(checked: boolean) =>
                  setValue("isFeatured", checked, { shouldDirty: true })
                }
              />
              Featured
            </label>
          </Panel>
        </TabsContent>

        <TabsContent value="variants" className="space-y-6 pt-4">
          {!initialData && (
            <Panel bodyClassName="p-5">
              <ChannelPicker value={channel} onChange={(c) => setValue("sellChannel", c, { shouldDirty: true })} />
            </Panel>
          )}

          <Panel
            title={initialData ? "Add variants" : "Variants"}
            description={initialData ? "Prices of the sizes it already has are above. A size you add here goes on sale when you save." : "Each size has its own price."}
            bodyClassName="p-0"
            actions={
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
                  })
                }
              >
                <Plus data-icon="inline-start" />
                Add variant
              </Button>
            }
          >
            {variantFields.length > 0 ? (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name <span className="text-destructive">*</span></TableHead>
                      <TableHead>SKU <span className="text-destructive">*</span></TableHead>
                      <TableHead>{channel === "SHOP" ? "Shop price (₹)" : "Online price (₹)"} <span className="text-destructive">*</span></TableHead>
                      {channel === "BOTH" && <TableHead>Shop price (₹)</TableHead>}
                      {channel !== "SHOP" && <TableHead>Old price (₹)</TableHead>}
                      <TableHead className="w-[1%]" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {variantFields.map((field, index) => (
                      <TableRow key={field.id}>
                        <TableCell>
                          <Input
                            aria-label={`Variant ${index + 1} name`}
                            aria-required="true"
                            {...register(`variants.${index}.name`)}
                            placeholder="Default"
                            aria-invalid={!!errors.variants?.[index]?.name}
                          />
                          <RowError>{errors.variants?.[index]?.name?.message}</RowError>
                        </TableCell>
                        <TableCell>
                          <Input
                            aria-label={`Variant ${index + 1} SKU`}
                            aria-required="true"
                            {...register(`variants.${index}.sku`)}
                            placeholder="SKU-001"
                            aria-invalid={!!errors.variants?.[index]?.sku}
                          />
                          <RowError>{errors.variants?.[index]?.sku?.message}</RowError>
                        </TableCell>
                        <TableCell>
                          <Input
                            aria-label={`Variant ${index + 1} price`}
                            aria-required="true"
                            type="number"
                            step="0.01"
                            {...register(`variants.${index}.price`)}
                            placeholder="0"
                            aria-invalid={!!errors.variants?.[index]?.price}
                          />
                          <RowError>{errors.variants?.[index]?.price?.message}</RowError>
                        </TableCell>
                        {channel === "BOTH" && (
                          <TableCell>
                            <Input
                              aria-label={`Variant ${index + 1} shop price`}
                              type="number"
                              step="0.01"
                              {...register(`variants.${index}.shopPrice`)}
                              placeholder="Same as online"
                            />
                          </TableCell>
                        )}
                        {channel !== "SHOP" && (
                          <TableCell>
                            <Input
                              aria-label={`Variant ${index + 1} old price`}
                              type="number"
                              step="0.01"
                              {...register(`variants.${index}.comparePrice`)}
                              placeholder="Optional"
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
              </div>
            ) : (
              <EmptyRow
                message={initialData ? "No new variants" : "No variants yet"}
                hint="Add one for each size or pot the product is sold in."
              />
            )}
          </Panel>
        </TabsContent>

        <TabsContent value="media" className="pt-4">
          <Panel title="Photos" bodyClassName={initialData ? undefined : "p-0"}>
            {initialData ? (
              <MediaUploader
                productId={initialData.id}
                existingMedia={initialData.media}
              />
            ) : (
              <EmptyRow
                message="Save the product first"
                hint="Photos attach to a saved product. Create it, then come back to this tab."
              />
            )}
          </Panel>
        </TabsContent>

        <TabsContent value="seo" className="pt-4">
          <Panel
            title="Search engines"
            description="Leave blank to use the name and short description."
            bodyClassName="space-y-4 p-5"
          >
            <div className="space-y-2">
              <Label htmlFor="seoTitle">SEO title</Label>
              <Input id="seoTitle" {...register("seoTitle")} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="seoDescription">Meta description</Label>
              <Textarea
                id="seoDescription"
                rows={3}
                {...register("seoDescription")}
              />
            </div>
          </Panel>
        </TabsContent>
      </Tabs>

      {/* Follows the form as it's filled in. */}
      <aside className="xl:sticky xl:top-20">
        <ProductPreview
          name={v.name}
          slug={v.slug}
          shortDescription={v.shortDescription}
          seoTitle={v.seoTitle}
          seoDescription={v.seoDescription}
          isFeatured={v.isFeatured}
          difficulty={v.difficulty || null}
          petSafe={v.petSafe ? v.petSafe === "true" : null}
          sellerName={initialData?.ownerOutlet?.name}
          prices={[...(initialData?.variants ?? []).map((x) => ({ price: Number(x.price), comparePrice: x.comparePrice && Number(x.comparePrice) })), ...(v.variants ?? [])]}
          images={[...(initialData?.media ?? [])].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.sortOrder - b.sortOrder).map((m) => m.url)}
        />
      </aside>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-pn-danger-tint px-4 py-3 text-sm font-medium text-pn-danger-ink">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Link href="/admin/products" className={cn(buttonVariants({ variant: "outline" }), "h-11 md:h-9")}>
          Cancel
        </Link>
        <Button type="submit" className="h-11 md:h-9" disabled={isSubmitting} aria-busy={isSubmitting}>
          {isSubmitting
            ? "Saving…"
            : initialData
              ? "Save changes"
              : "Create product"}
        </Button>
      </div>
    </form>
  )
}

const RowError = ({ children }: { children?: string }) =>
  children ? <p className="mt-1 text-xs font-medium text-destructive">{children}</p> : null
