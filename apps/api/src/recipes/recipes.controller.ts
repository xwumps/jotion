import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../common/request-context';
import { UUID } from '../common/uuid.pipe';
import { MealsService } from './meals.service';
import { RecipesService } from './recipes.service';
import { ShoppingService } from './shopping.service';

@Controller()
export class RecipesController {
  constructor(
    private readonly recipes: RecipesService,
    private readonly meals: MealsService,
    private readonly shopping: ShoppingService,
  ) {}

  @Get('workspaces/:id/recipes')
  list(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.recipes.list(u, id);
  }

  @Get('workspaces/:id/recipes/summary')
  summary(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Query() query: unknown) {
    return this.recipes.summary(u, id, query);
  }

  @Post('workspaces/:id/recipes')
  create(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.recipes.create(u, id, body);
  }

  /** Rezept von einer Seite holen */
  @Post('workspaces/:id/recipes/import')
  import(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.recipes.import(u, id, body);
  }

  @Get('recipes/:id')
  get(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.recipes.get(u, id);
  }

  @Patch('recipes/:id')
  update(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.recipes.update(u, id, body);
  }

  @Delete('recipes/:id')
  @HttpCode(204)
  remove(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.recipes.remove(u, id);
  }

  /** Eigener Favorit und eigene Sterne */
  @Put('recipes/:id/mark')
  @HttpCode(204)
  mark(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.recipes.mark(u, id, body);
  }

  @Post('recipes/:id/cooked')
  @HttpCode(200)
  cooked(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.recipes.cooked(u, id, body);
  }

  @Get('workspaces/:id/meals')
  listMeals(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Query() query: unknown) {
    return this.meals.list(u, id, query);
  }

  @Post('workspaces/:id/meals')
  createMeal(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.meals.create(u, id, body);
  }

  @Patch('meals/:id')
  updateMeal(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.meals.update(u, id, body);
  }

  @Delete('meals/:id')
  @HttpCode(204)
  removeMeal(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.meals.remove(u, id);
  }

  @Get('workspaces/:id/shopping')
  listShopping(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.shopping.list(u, id);
  }

  /** Einträge dazulegen; was schon offen auf der Liste steht, wird zusammengezählt */
  @Post('workspaces/:id/shopping')
  addShopping(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.shopping.add(u, id, body);
  }

  /** Erledigtes wegräumen */
  @Delete('workspaces/:id/shopping/done')
  @HttpCode(204)
  clearShopping(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.shopping.clearDone(u, id);
  }

  @Patch('shopping/:id')
  updateShopping(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.shopping.update(u, id, body);
  }

  @Delete('shopping/:id')
  @HttpCode(204)
  removeShopping(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.shopping.remove(u, id);
  }
}
