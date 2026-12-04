import { z } from "zod";

const integerAmount = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const productSku = z.string().trim().min(1, "کد کالا الزامی است").max(64)
  .regex(/^[\p{L}\p{N}._/-]+$/u, "کد کالا فقط می‌تواند شامل حروف، عدد، نقطه، خط تیره و / باشد")
  .transform(value => value.toLocaleUpperCase("en-US"));

const productFields = {
  sku: productSku,
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().min(1).max(80),
  unit: z.string().trim().min(1).max(30),
  price: integerAmount,
  stock: integerAmount,
  brand: z.string().trim().max(80).optional(),
  wholesalePrice: integerAmount.nullable().optional(),
  keyAccountPrice: integerAmount.nullable().optional(),
};

export const createProductSchema = z.object(productFields).transform(data => ({
  ...data,
  brand: data.brand ?? "",
  wholesalePrice: data.wholesalePrice ?? null,
  keyAccountPrice: data.keyAccountPrice ?? null,
}));

export const updateProductSchema = z.object(productFields).partial().superRefine((data, ctx) => {
  if (Object.keys(data).length === 0) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "حداقل یک فیلد برای ویرایش ارسال کنید" });
  }
});

export const normalizeProductSku = (sku: string) => sku.trim().toLocaleUpperCase("en-US");

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
