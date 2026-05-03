import { useState } from "react";
import { useLocation } from "wouter";
import { useCreateGroup, useGetMe } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Form, FormControl, FormField, FormItem, FormMessage, FormDescription } from "@/components/ui/form";
import { Zap, Plus, Trash2, AlertTriangle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ImageUploader } from "@/components/image-uploader";

const memberSchema = z.object({
  xHandle: z.string().min(1, "Required").max(32),
  displayName: z.string().min(1, "Required").max(64),
  basisPoints: z.coerce.number().min(0).max(10000),
});

const launchSchema = z.object({
  name: z.string().min(1, "Name is required").max(32),
  ticker: z.string().min(1, "Ticker is required").max(10),
  description: z.string().min(1, "Description is required").max(280),
  imageUrl: z.string().optional().or(z.literal("")),
  members: z.array(memberSchema).min(1).max(20),
}).refine(data => {
  const totalBps = data.members.reduce((sum, m) => sum + m.basisPoints, 0);
  return totalBps <= 9500;
}, {
  message: "Total member BPS cannot exceed 9500 (500 BPS reserved for protocol)",
  path: ["members"]
});

type LaunchFormValues = z.infer<typeof launchSchema>;

export default function NewGroup() {
  const [, setLocation] = useLocation();
  const { data: me } = useGetMe();
  const createGroup = useCreateGroup();
  
  const form = useForm<LaunchFormValues>({
    resolver: zodResolver(launchSchema),
    defaultValues: {
      name: "",
      ticker: "",
      description: "",
      imageUrl: "",
      members: me?.user ? [{
        xHandle: me.user.xHandle,
        displayName: me.user.displayName,
        basisPoints: 9500
      }] : [],
    },
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "members",
  });

  const totalBps = form.watch("members").reduce((sum, m) => sum + (Number(m.basisPoints) || 0), 0);

  const onSubmit = async (data: LaunchFormValues) => {
    try {
      const payload = {
        ...data,
        imageUrl: data.imageUrl || null,
        members: data.members.map(m => ({
          ...m,
          xHandle: m.xHandle.startsWith('@') ? m.xHandle.slice(1) : m.xHandle
        }))
      };
      
      const group = await createGroup.mutateAsync({ data: payload });
      setLocation(`/groups/${group.id}`);
    } catch (error) {
      console.error("Failed to launch group", error);
    }
  };

  if (!me?.user) {
    return (
      <div className="container mx-auto px-4 py-24 text-center">
        <Alert className="max-w-md mx-auto bg-card border-primary/20">
          <AlertTriangle className="h-4 w-4 text-primary" />
          <AlertTitle>Authentication Required</AlertTitle>
          <AlertDescription className="mt-2">
            You must be connected to X to launch a new coin.
            <div className="mt-4">
              <Button onClick={() => setLocation("/login")}>Connect with X</Button>
            </div>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8 max-w-3xl">
      <div className="mb-8">
        <h1 className="text-3xl font-bold font-mono tracking-tight text-glow flex items-center gap-3">
          <Zap className="h-8 w-8 text-primary" />
          LAUNCH PROTOCOL
        </h1>
        <p className="text-muted-foreground">Deploy a new token-gated group to Bags.</p>
      </div>

      <Card className="bg-card/50 backdrop-blur border-border/50">
        <CardContent className="p-6">
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
              
              <div className="grid md:grid-cols-2 gap-6">
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <Label className="font-mono text-xs text-muted-foreground">GROUP NAME</Label>
                      <FormControl>
                        <Input placeholder="e.g. Solana Devs" className="font-bold text-lg bg-background/50" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="ticker"
                  render={({ field }) => (
                    <FormItem>
                      <Label className="font-mono text-xs text-muted-foreground">TICKER</Label>
                      <FormControl>
                        <div className="relative">
                          <span className="absolute left-3 top-3 text-muted-foreground font-mono">$</span>
                          <Input placeholder="SOLDEV" className="pl-7 font-mono font-bold text-lg uppercase bg-background/50" {...field} onChange={e => field.onChange(e.target.value.toUpperCase())} />
                        </div>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem>
                    <Label className="font-mono text-xs text-muted-foreground">DESCRIPTION</Label>
                    <FormControl>
                      <Textarea placeholder="What is this group about?" className="resize-none bg-background/50" rows={3} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="imageUrl"
                render={({ field }) => (
                  <FormItem>
                    <Label className="font-mono text-xs text-muted-foreground">GROUP IMAGE (OPTIONAL)</Label>
                    <FormControl>
                      <ImageUploader
                        value={field.value || null}
                        onChange={(v) => field.onChange(v || "")}
                        label="Upload"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="space-y-4 pt-6 border-t border-border/50">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-mono font-bold text-lg">FOUNDING MEMBERS</h3>
                    <p className="text-sm text-muted-foreground">Allocate the initial fee share (max 9500 BPS total)</p>
                  </div>
                  <Button 
                    type="button" 
                    variant="outline" 
                    size="sm" 
                    onClick={() => append({ xHandle: "", displayName: "", basisPoints: 0 })}
                    className="font-mono text-xs border-primary/50 text-primary hover:bg-primary hover:text-primary-foreground"
                    disabled={fields.length >= 20}
                  >
                    <Plus className="h-3 w-3 mr-1" /> ADD MEMBER
                  </Button>
                </div>

                <div className="bg-background/30 rounded-lg p-4 space-y-4 border border-border/30">
                  {fields.map((field, index) => (
                    <div key={field.id} className="flex flex-wrap md:flex-nowrap gap-3 items-start">
                      <div className="flex-1 min-w-[200px]">
                        <FormField
                          control={form.control}
                          name={`members.${index}.xHandle`}
                          render={({ field }) => (
                            <FormItem>
                              <FormControl>
                                <Input placeholder="X Handle" className="font-mono text-sm" {...field} />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>
                      <div className="flex-1 min-w-[200px]">
                        <FormField
                          control={form.control}
                          name={`members.${index}.displayName`}
                          render={({ field }) => (
                            <FormItem>
                              <FormControl>
                                <Input placeholder="Display Name" className="text-sm" {...field} />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>
                      <div className="w-32">
                        <FormField
                          control={form.control}
                          name={`members.${index}.basisPoints`}
                          render={({ field }) => (
                            <FormItem>
                              <FormControl>
                                <div className="relative">
                                  <Input type="number" placeholder="BPS" className="font-mono text-sm pr-10" {...field} />
                                  <span className="absolute right-3 top-2.5 text-xs text-muted-foreground font-mono">BPS</span>
                                </div>
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>
                      {fields.length > 1 && (
                        <Button 
                          type="button" 
                          variant="ghost" 
                          size="icon" 
                          onClick={() => remove(index)}
                          className="text-muted-foreground hover:text-destructive shrink-0"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  ))}
                  
                  {form.formState.errors.members?.root && (
                    <p className="text-sm font-medium text-destructive mt-2">
                      {form.formState.errors.members.root.message}
                    </p>
                  )}
                </div>

                <div className="flex justify-between items-center bg-secondary/30 p-3 rounded-md border border-border/30">
                  <span className="font-mono text-sm text-muted-foreground">ALLOCATION</span>
                  <div className="flex items-center gap-4">
                    <span className="font-mono text-sm">
                      PROTOCOL: <span className="text-accent">500 BPS</span>
                    </span>
                    <span className="font-mono text-sm">
                      MEMBERS: <span className={totalBps > 9500 ? "text-destructive" : "text-primary"}>{totalBps} BPS</span>
                    </span>
                    <span className="font-mono text-sm text-muted-foreground">
                      TOTAL: {totalBps + 500}/10000
                    </span>
                  </div>
                </div>
              </div>

              <Button 
                type="submit" 
                className="w-full h-14 text-lg font-mono font-bold bg-primary text-primary-foreground hover:bg-primary/90 box-glow"
                disabled={createGroup.isPending}
              >
                {createGroup.isPending ? "DEPLOYING TO BAGS..." : "LAUNCH PROTOCOL"}
              </Button>
              
              <p className="text-center text-xs font-mono text-muted-foreground">
                Protocol fee: 500 BPS (5%) to GROUPCHAT
              </p>
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}
