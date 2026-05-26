"use client";

import { useForm, Controller } from "react-hook-form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export interface InputFieldSchema {
  key: string;
  label: string;
  type:
    | "text"
    | "textarea"
    | "number"
    | "select"
    | "multiSelect"
    | "date"
    | "dateRange"
    | "switch"
    | "slider";
  placeholder?: string;
  required?: boolean;
  options?: { label: string; value: string }[];
  min?: number;
  max?: number;
  step?: number;
  defaultValue?: unknown;
}

interface DynamicFormRendererProps {
  fields: InputFieldSchema[];
  onSubmit: (data: Record<string, unknown>) => void;
  loading?: boolean;
  submitLabel?: string;
}

export function DynamicFormRenderer({
  fields,
  onSubmit,
  loading,
  submitLabel = "Run Agent",
}: DynamicFormRendererProps) {
  const { control, handleSubmit, register } = useForm();

  const renderField = (field: InputFieldSchema) => {
    switch (field.type) {
      case "text":
        return (
          <Input
            {...register(field.key, { required: field.required })}
            placeholder={field.placeholder}
          />
        );
      case "textarea":
        return (
          <Textarea
            {...register(field.key, { required: field.required })}
            placeholder={field.placeholder}
            rows={3}
          />
        );
      case "number":
        return (
          <Input
            type="number"
            {...register(field.key, {
              required: field.required,
              valueAsNumber: true,
            })}
            placeholder={field.placeholder}
            min={field.min}
            max={field.max}
          />
        );
      case "select":
        return (
          <Controller
            name={field.key}
            control={control}
            render={({ field: f }) => (
              <Select onValueChange={f.onChange} value={f.value}>
                <SelectTrigger>
                  <SelectValue placeholder={field.placeholder || "Select..."} />
                </SelectTrigger>
                <SelectContent>
                  {field.options?.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        );
      case "switch":
        return (
          <Controller
            name={field.key}
            control={control}
            render={({ field: f }) => (
              <Switch checked={f.value} onCheckedChange={f.onChange} />
            )}
          />
        );
      case "slider":
        return (
          <Controller
            name={field.key}
            control={control}
            render={({ field: f }) => (
              <Slider
                min={field.min || 0}
                max={field.max || 100}
                step={field.step || 1}
                value={[f.value || field.min || 0]}
                onValueChange={(v) => {
                  const val = Array.isArray(v) ? v[0] : v;
                  f.onChange(val);
                }}
              />
            )}
          />
        );
      case "date":
        return (
          <Input
            type="date"
            {...register(field.key, { required: field.required })}
          />
        );
      default:
        return (
          <Input
            {...register(field.key, { required: field.required })}
            placeholder={field.placeholder}
          />
        );
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      {fields.map((field) => (
        <div key={field.key} className="space-y-1.5">
          <Label htmlFor={field.key} className="text-sm text-zinc-700">
            {field.label}
            {field.required && <span className="text-red-500 ml-0.5">*</span>}
          </Label>
          {renderField(field)}
        </div>
      ))}
      <Button type="submit" className="w-full" disabled={loading}>
        {loading ? "Running..." : submitLabel}
      </Button>
    </form>
  );
}
