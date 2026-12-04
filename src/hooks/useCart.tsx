
import { useState, useEffect, createContext, useContext, ReactNode } from 'react';
import { Cart, CartItem } from '@/types/marketplace';
import { toast } from '@/hooks/use-toast';

interface CartContextType {
  cart: Cart;
  addToCart: (product: CartItem['product'], quantity?: number) => void;
  removeFromCart: (productId: string) => void;
  updateQuantity: (productId: string, quantity: number, available?: number) => void;
  clearCart: () => void;
  getCartTotal: () => number;
  getCartItemCount: () => number;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export const CartProvider = ({ children }: { children: ReactNode }) => {
  const [cart, setCart] = useState<Cart>(() => {
    try {
      const saved=JSON.parse(localStorage.getItem('marketplace-cart')||'null');
      if(Array.isArray(saved?.items)){
        const items: CartItem[]=saved.items.filter((item:CartItem)=>item?.product?.id && Number.isInteger(item.quantity) && item.quantity>0 && Number.isFinite(item.product.preco)).map((item:CartItem)=>({...item,subtotal:item.product.preco*item.quantity}));
        return {items,total:items.reduce((n,i)=>n+i.subtotal,0),itemCount:items.reduce((n,i)=>n+i.quantity,0)};
      }
    }catch{}
    return {items:[],total:0,itemCount:0};
  });

  // Save cart to localStorage whenever it changes
  useEffect(() => {
    try { localStorage.setItem('marketplace-cart', JSON.stringify(cart)); } catch { /* Browsing can continue without local storage. */ }
  }, [cart]);

  const addToCart = (product: CartItem['product'], quantity: number = 1) => {
    if (!Number.isSafeInteger(quantity) || quantity < 1) return;
    setCart(prevCart => {
      const existingItemIndex = prevCart.items.findIndex(item => item.product.id === product.id);
      let newItems: CartItem[];

      if (existingItemIndex >= 0) {
        // Product already in cart, update quantity
        newItems = [...prevCart.items];
        const newQuantity = newItems[existingItemIndex].quantity + quantity;
        
        // Check stock limit
        if (newQuantity > product.quantidadeEstoque) {
          toast({
            title: "Estoque insuficiente",
            description: `Apenas ${product.quantidadeEstoque} unidades disponíveis.`,
            variant: "destructive"
          });
          return prevCart;
        }

        newItems[existingItemIndex] = {
          ...newItems[existingItemIndex],
          product: { ...product, referral: newItems[existingItemIndex].product.referral || product.referral },
          quantity: newQuantity,
          subtotal: newQuantity * product.preco
        };
      } else {
        // New product, add to cart
        if (quantity > product.quantidadeEstoque) {
          toast({
            title: "Estoque insuficiente",
            description: `Apenas ${product.quantidadeEstoque} unidades disponíveis.`,
            variant: "destructive"
          });
          return prevCart;
        }

        const newItem: CartItem = {
          product,
          quantity,
          subtotal: quantity * product.preco
        };
        newItems = [...prevCart.items, newItem];
      }

      const total = newItems.reduce((sum, item) => sum + item.subtotal, 0);
      const itemCount = newItems.reduce((sum, item) => sum + item.quantity, 0);

      toast({
        title: "Produto adicionado",
        description: `${product.nome} foi adicionado ao carrinho.`,
      });

      return {
        items: newItems,
        total,
        itemCount
      };
    });
  };

  const removeFromCart = (productId: string) => {
    setCart(prevCart => {
      const newItems = prevCart.items.filter(item => item.product.id !== productId);
      const total = newItems.reduce((sum, item) => sum + item.subtotal, 0);
      const itemCount = newItems.reduce((sum, item) => sum + item.quantity, 0);

      toast({
        title: "Produto removido",
        description: "Item removido do carrinho.",
      });

      return {
        items: newItems,
        total,
        itemCount
      };
    });
  };

  const updateQuantity = (productId: string, quantity: number, available?: number) => {
    if (!Number.isSafeInteger(quantity)) return;
    if (quantity <= 0) {
      removeFromCart(productId);
      return;
    }

    setCart(prevCart => {
      const newItems = prevCart.items.map(item => {
        if (item.product.id === productId) {
          if (quantity > (available ?? item.product.quantidadeEstoque)) {
            toast({
              title: "Estoque insuficiente",
              description: `Apenas ${item.product.quantidadeEstoque} unidades disponíveis.`,
              variant: "destructive"
            });
            return item;
          }
          
          return {
            ...item,
            product: { ...item.product, quantidadeEstoque: available ?? item.product.quantidadeEstoque },
            quantity,
            subtotal: quantity * item.product.preco
          };
        }
        return item;
      });

      const total = newItems.reduce((sum, item) => sum + item.subtotal, 0);
      const itemCount = newItems.reduce((sum, item) => sum + item.quantity, 0);

      return {
        items: newItems,
        total,
        itemCount
      };
    });
  };

  const clearCart = () => {
    setCart({
      items: [],
      total: 0,
      itemCount: 0
    });
    
    toast({
      title: "Carrinho limpo",
      description: "Todos os itens foram removidos do carrinho.",
    });
  };

  const getCartTotal = () => cart.total;
  const getCartItemCount = () => cart.itemCount;

  return (
    <CartContext.Provider value={{
      cart,
      addToCart,
      removeFromCart,
      updateQuantity,
      clearCart,
      getCartTotal,
      getCartItemCount
    }}>
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (context === undefined) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
};
