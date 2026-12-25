import { Module } from '@nestjs/common';
import { ContentModule } from '../content/content.module';
import { FilesModule } from '../files/files.module';
import { MealsService } from './meals.service';
import { RecipesController } from './recipes.controller';
import { RecipesService } from './recipes.service';
import { ShoppingService } from './shopping.service';

@Module({
  imports: [ContentModule, FilesModule],
  controllers: [RecipesController],
  providers: [RecipesService, MealsService, ShoppingService],
})
export class RecipesModule {}
