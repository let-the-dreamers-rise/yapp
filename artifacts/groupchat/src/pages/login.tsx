import { useLocation } from "wouter";
import { useLogin, useGetMe } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Terminal, Twitter } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Form, FormControl, FormField, FormItem, FormMessage } from "@/components/ui/form";
import { useQueryClient } from "@tanstack/react-query";
import { getGetMeQueryKey } from "@workspace/api-client-react";

const loginSchema = z.object({
  xHandle: z.string().min(1, "X handle is required").max(32),
  displayName: z.string().min(1, "Display name is required").max(64),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export default function Login() {
  const [, setLocation] = useLocation();
  const loginMutation = useLogin();
  const queryClient = useQueryClient();

  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      xHandle: "",
      displayName: "",
    },
  });

  const onSubmit = async (data: LoginFormValues) => {
    try {
      // Remove @ if user included it
      const cleanHandle = data.xHandle.startsWith('@') ? data.xHandle.slice(1) : data.xHandle;
      
      const user = await loginMutation.mutateAsync({
        data: {
          xHandle: cleanHandle,
          displayName: data.displayName,
        }
      });
      
      queryClient.setQueryData(getGetMeQueryKey(), { user });
      setLocation("/");
    } catch (error) {
      console.error("Login failed", error);
    }
  };

  return (
    <div className="min-h-[calc(100vh-3.5rem)] flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,hsla(var(--primary)/0.1)_0%,transparent_50%)] pointer-events-none" />
      
      <Card className="w-full max-w-md bg-card/80 backdrop-blur border-primary/20 shadow-2xl relative z-10">
        <CardHeader className="space-y-4 text-center">
          <div className="mx-auto w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center border border-primary/20">
            <Terminal className="h-6 w-6 text-primary" />
          </div>
          <div>
            <CardTitle className="text-2xl font-bold tracking-tight">Connect with X</CardTitle>
            <CardDescription>Demo authentication for GROUPCHAT hackathon</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
              <FormField
                control={form.control}
                name="xHandle"
                render={({ field }) => (
                  <FormItem>
                    <Label>X Handle</Label>
                    <FormControl>
                      <div className="relative">
                        <Twitter className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                        <Input 
                          placeholder="solana" 
                          className="pl-9 font-mono bg-background/50" 
                          {...field} 
                        />
                      </div>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="displayName"
                render={({ field }) => (
                  <FormItem>
                    <Label>Display Name</Label>
                    <FormControl>
                      <Input 
                        placeholder="Solana Official" 
                        className="bg-background/50" 
                        {...field} 
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <Button 
                type="submit" 
                className="w-full font-mono font-bold bg-primary text-primary-foreground hover:bg-primary/90 box-glow"
                disabled={loginMutation.isPending}
              >
                {loginMutation.isPending ? "CONNECTING..." : "ENTER PROTOCOL"}
              </Button>
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}
